#!/usr/bin/env python3
"""Build one listening episode (audio + payload + phrases) for VSTEP Master.

Reads a dialogue script, renders it with Kokoro-82M (2 voices, rotating every
episode), writes build/<slug>/ with:
  episode.mp3   mono 96 kbps, loudnorm -16 LUFS
  payload.json  API body for POST /api/admin/listening (timestamps measured, not estimated)
  phrases.json  vocabulary rows for POST /api/admin/vocabulary/import

Script format (see listening/scripts/README.md):

    # slug: office-small-talk-01
    # title: Small talk ở văn phòng
    # topic: Office small talk
    # level: A2-B1

    A: Morning! You're in early today.
    VI: Chào buổi sáng! Hôm nay anh đến sớm thế.

    B: Yeah, the traffic was actually okay for once.
    VI: Ừ, hôm nay đường đi lại bất ngờ thoáng.

    # phrases
    in early today | đến sớm hôm nay | dùng khi ai đó tới sớm

Run with the Kokoro venv:
    /home/ast/venvs/kokoro-tts/bin/python tools/listening_build.py listening/scripts/x.md
"""
from __future__ import annotations

import argparse
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
from typing import NoReturn

import numpy as np
import soundfile as sf

SR = 24000
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
STATE_PATH = os.path.join(HERE, ".voice_rotation.json")

KOKORO_DIR = os.environ.get("KOKORO_DIR", "/home/ast/venvs/kokoro-tts")
KOKORO_MODEL = os.path.join(KOKORO_DIR, "models", "kokoro-v1.0.onnx")
KOKORO_VOICES = os.path.join(KOKORO_DIR, "models", "voices-v1.0.bin")

# Voices approved by the owner; rotate the pair every episode.
MALE_POOL = ["am_fenrir", "am_liam", "am_eric", "am_puck"]
FEMALE_POOL = ["af_heart", "af_bella", "af_jessica", "af_sky"]

# Slightly slower than the reference podcast: learners are A2-B1.
SPEED = {"A": 0.86, "B": 0.89}
PAUSE_CLAUSE = 0.38
PAUSE_TURN = {"A": 0.75, "B": 0.62}

DEFAULT_REPO = "hoangsonbusiness/en-learning"
# Owner đã nới 09/12: gần 4 phút cũng ổn, không cần cứng 5-7.
MIN_MINUTES, MAX_MINUTES = 4.0, 7.5
OVERLAP_TOLERANCE_MS = 250


def fail(message: str) -> NoReturn:
    sys.exit(f"error: {message}")


# ---------------------------------------------------------------- script parsing
def parse_script(path: str) -> dict:
    meta: dict[str, str] = {}
    turns: list[dict[str, str]] = []
    phrases: list[dict[str, str]] = []
    labels: list[str] = []
    in_phrases = False
    pending: tuple[str, str] | None = None  # (label, english text) waiting for its VI line

    with open(path, encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("//"):
                continue
            if line.lower().replace("#", "").strip() == "phrases":
                in_phrases = True
                continue
            if line.startswith("#"):
                body = line.lstrip("#").strip()
                if not in_phrases and ":" in body:
                    key, value = body.split(":", 1)
                    meta[key.strip().lower()] = value.strip()
                continue

            if in_phrases:
                parts = [part.strip() for part in line.split("|")]
                if len(parts) < 2 or not parts[0] or not parts[1]:
                    fail(f"dòng phrases sai định dạng 'english | vietnamese [| notes]': {line}")
                phrases.append({
                    "english": parts[0],
                    "vietnamese": parts[1],
                    "notes": parts[2] if len(parts) > 2 else "",
                })
                continue

            if line.upper().startswith("VI:"):
                if pending is None:
                    fail(f"dòng VI: không có câu tiếng Anh phía trước: {line}")
                label, english = pending
                turns.append({"speaker": "A" if labels.index(label) == 0 else "B",
                              "en": english, "vi": line.split(":", 1)[1].strip()})
                pending = None
                continue

            match = re.match(r"^\**\s*([A-Za-z][A-Za-z .'-]{0,20}?)\s*\**\s*:\s*(.+)$", line)
            if not match:
                fail(f"dòng không đọc được (cần 'Tên: câu thoại' hoặc 'VI: bản dịch'): {line}")
            label, text = match.group(1).strip(), match.group(2).strip()
            text = re.sub(r"[*_`]", "", text).strip()
            if pending is not None:
                fail(f"câu '{pending[1][:40]}...' thiếu dòng VI: ngay sau nó")
            if label not in labels:
                labels.append(label)
                if len(labels) > 2:
                    fail(f"chỉ hỗ trợ 2 người nói, gặp người thứ 3: {label}")
            pending = (label, text)

    if pending is not None:
        fail("câu cuối cùng thiếu dòng VI: tương ứng")
    if len(turns) < 10 and not meta.get("allow_short"):
        fail(f"hội thoại quá ngắn ({len(turns)} câu), cần ít nhất 10 câu cho bài 5-7 phút "
             "(thêm '# allow_short: true' nếu chỉ render mẫu giọng)")
    if not phrases:
        fail("thiếu khối '# phrases' (english | vietnamese | notes)")
    for key in ("slug", "title", "topic"):
        if not meta.get(key):
            fail(f"thiếu metadata '# {key}: ...'")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,78}[a-z0-9]", meta["slug"]):
        fail(f"slug không hợp lệ: {meta['slug']}")

    return {"meta": meta, "lines": turns, "phrases": phrases, "labels": labels}


# ---------------------------------------------------------------- voice rotation
def load_state() -> dict:
    if os.path.exists(STATE_PATH):
        with open(STATE_PATH, encoding="utf-8") as handle:
            return json.load(handle)
    return {"pairs": [], "pos": 0, "cycle_index": 0, "history": []}


def save_state(state: dict) -> None:
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(state, handle, indent=1, ensure_ascii=False)
    os.replace(tmp, STATE_PATH)


def build_pair_cycle(state: dict) -> list[list[str]]:
    combos = [(m, f) for m in MALE_POOL for f in FEMALE_POOL]
    random.Random((state.get("cycle_index", 0) + 1) * 7919).shuffle(combos)
    ordered: list[list[str]] = []
    last_m = last_f = None
    while combos:
        pick = next((i for i, (m, f) in enumerate(combos) if m != last_m and f != last_f), None)
        if pick is None:
            pick = next((i for i, (m, _) in enumerate(combos) if m != last_m), 0)
        m, f = combos.pop(pick)
        ordered.append([m, f])
        last_m, last_f = m, f
    state["cycle_index"] = state.get("cycle_index", 0) + 1
    return ordered


def next_pair(state: dict) -> tuple[str, str]:
    if state.get("pos", 0) >= len(state.get("pairs") or []):
        state["pairs"] = build_pair_cycle(state)
        state["pos"] = 0
    male, female = state["pairs"][state["pos"]]
    state["pos"] += 1
    return male, female


# ---------------------------------------------------------------- rendering
def speed_for(sentence: str, base: float) -> float:
    words = len(sentence.split())
    if words <= 4:
        return base + 0.04
    if words >= 14:
        return base - 0.03
    return base


def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


def render(
    lines: list[dict[str, str]],
    voice_map: dict[str, str],
    kokoro,
    speed_map: dict[str, float] | None = None,
) -> tuple[np.ndarray, list[dict[str, int]]]:
    chunks: list[np.ndarray] = []
    samples = 0
    timings: list[dict[str, int]] = []
    render_start = time.time()
    total_sentences = 0

    for line in lines:
        speaker = line["speaker"]
        voice = voice_map[speaker]
        base = (speed_map or SPEED)[speaker]
        line_start = samples
        sentences = split_sentences(line["en"])
        if not sentences:
            fail(f"câu rỗng: {line['en']}")
        for index, sentence in enumerate(sentences):
            audio, sr = kokoro.create(sentence, voice=voice, speed=speed_for(sentence, base), lang="en-us")
            if sr != SR:
                fail(f"Kokoro trả sample rate {sr}, cần {SR}")
            chunks.append(np.asarray(audio, dtype="float32"))
            samples += len(audio)
            total_sentences += 1
            if index < len(sentences) - 1:
                gap = np.zeros(int(SR * PAUSE_CLAUSE), dtype="float32")
                chunks.append(gap)
                samples += len(gap)
        timings.append({
            "startMs": round(line_start * 1000 / SR),
            "endMs": round(samples * 1000 / SR),
        })
        gap = np.zeros(int(SR * PAUSE_TURN[speaker]), dtype="float32")
        chunks.append(gap)
        samples += len(gap)

    wav = np.concatenate(chunks)
    # normalize before loudnorm so ffmpeg has predictable headroom
    peak = float(np.max(np.abs(wav))) or 1.0
    wav = (wav / peak * 0.89).astype("float32")
    print(f"render: {len(lines)} câu, {total_sentences} câu ngắn, {samples / SR:.1f}s, "
          f"{time.time() - render_start:.0f}s (RTF {(time.time() - render_start) / (samples / SR):.2f})")
    return wav, timings


def encode(wav: np.ndarray, out_path: str) -> None:
    raw = out_path + ".wav"
    sf.write(raw, wav, SR)
    try:
        subprocess.run([
            "ffmpeg", "-y", "-i", raw,
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            # 64 kbps mono keeps 5-7 minute episodes under Vercel's 4.5 MB function
            # response limit when streamed through /api/listening/:id/audio.
            "-ac", "1", "-ar", str(SR), "-c:a", "libmp3lame", "-b:a", "64k",
            out_path,
        ], check=True, capture_output=True)
    except subprocess.CalledProcessError as error:
        fail(f"ffmpeg lỗi: {error.stderr.decode()[-800:]}")
    finally:
        os.remove(raw)


def probe_duration_ms(path: str) -> int:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    return round(float(out) * 1000)


# ---------------------------------------------------------------- payload
def build_payload(script: dict, timings: list[dict[str, int]], audio_path: str,
                  duration_ms: int, audio_url: str, kind: str) -> dict:
    meta = script["meta"]
    lines = []
    for index, (line, timing) in enumerate(zip(script["lines"], timings), start=1):
        lines.append({
            "seq": index,
            "speaker": line["speaker"],
            "textEn": line["en"],
            "textVi": line["vi"],
            "startMs": timing["startMs"],
            "endMs": timing["endMs"],
        })
    return {
        "slug": meta["slug"],
        "title": meta["title"],
        "topic": meta["topic"],
        "level": meta.get("level", "A2-B1"),
        "audioUrl": audio_url,
        "audioBytes": os.path.getsize(audio_path),
        "durationMs": duration_ms,
        "lines": lines,
        "kind": kind,
    }


def check_payload(payload: dict) -> list[str]:
    """Mirror of server/listening.ts validation so bad builds never reach the API."""
    problems: list[str] = []
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,78}[a-z0-9]", payload["slug"]):
        problems.append("slug sai định dạng")
    if not payload["audioUrl"].startswith("https://"):
        problems.append("audioUrl không phải https")
    previous_end = -1
    for index, line in enumerate(payload["lines"], start=1):
        if line["seq"] != index:
            problems.append(f"lines[{index}] seq lệch")
        if line["endMs"] <= line["startMs"]:
            problems.append(f"lines[{index}] endMs <= startMs")
        if line["endMs"] > payload["durationMs"] + 1000:
            problems.append(f"lines[{index}] vượt quá durationMs")
        if previous_end >= 0 and line["startMs"] < previous_end - OVERLAP_TOLERANCE_MS:
            problems.append(f"lines[{index}] chồng lên câu trước {previous_end - line['startMs']}ms")
        previous_end = line["endMs"]
    return problems


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("script", help="đường dẫn file hội thoại .md")
    parser.add_argument("--out-dir", default=os.path.join(REPO, "build"))
    parser.add_argument("--voices", default=None, help="A=am_fenrir,B=af_heart (bỏ qua xoay giọng)")
    parser.add_argument("--audio-url", default=None,
                        help="URL https của mp3 (mặc định suy ra từ GitHub release listen-<slug>)")
    parser.add_argument("--repo", default=DEFAULT_REPO)
    parser.add_argument("--kind", default="podcast", choices=["podcast", "test"])
    parser.add_argument("--no-state", action="store_true", help="không ghi lịch sử xoay giọng")
    parser.add_argument("--speed-a", type=float, default=SPEED["A"], help="tốc độ giọng A (mặc định 0.86)")
    parser.add_argument("--speed-b", type=float, default=SPEED["B"], help="tốc độ giọng B (mặc định 0.89)")
    args = parser.parse_args()

    script = parse_script(args.script)
    word_count = sum(len(line["en"].split()) for line in script["lines"])
    print(f"script: {args.script} — {len(script['lines'])} lượt, {word_count} từ, {len(script['phrases'])} cụm từ")

    state = load_state()
    if args.voices:
        pairs = dict(item.split("=", 1) for item in args.voices.split(","))
        voice_map = {"A": pairs["A"], "B": pairs["B"]}
        rotated = False
    else:
        male, female = next_pair(state)
        voice_map = {"A": male, "B": female}
        rotated = True
    print(f"voices: A={voice_map['A']}  B={voice_map['B']}")

    from kokoro_onnx import Kokoro
    kokoro = Kokoro(KOKORO_MODEL, KOKORO_VOICES)

    wav, timings = render(script["lines"], voice_map, kokoro,
                          {"A": args.speed_a, "B": args.speed_b})

    slug = script["meta"]["slug"]
    out_dir = os.path.join(args.out_dir, slug)
    os.makedirs(out_dir, exist_ok=True)
    audio_path = os.path.join(out_dir, "episode.mp3")
    encode(wav, audio_path)

    duration_ms = probe_duration_ms(audio_path)
    measured_ms = timings[-1]["endMs"]
    audio_url = args.audio_url or (
        f"https://github.com/{args.repo}/releases/download/listen-{slug}/episode.mp3")
    payload = build_payload(script, timings, audio_path, duration_ms, audio_url, args.kind)
    payload.pop("kind", None)

    problems = check_payload(payload)
    if problems:
        fail("payload không hợp lệ:\n  - " + "\n  - ".join(problems))

    with open(os.path.join(out_dir, "payload.json"), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    phrase_rows = [{
        "excelRow": index + 2,
        "topic": script["meta"]["topic"],
        "english": item["english"],
        "vietnamese": item["vietnamese"],
        "notes": item["notes"] or None,
    } for index, item in enumerate(script["phrases"])]
    with open(os.path.join(out_dir, "phrases.json"), "w", encoding="utf-8") as handle:
        json.dump({"rows": phrase_rows}, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    minutes = duration_ms / 60000
    print(f"audio: {audio_path} — {minutes:.2f} phút, {os.path.getsize(audio_path) / 1024:.0f} KB, "
          f"{len(payload['lines'])} câu, nói {measured_ms / 1000:.1f}s")
    print(f"payload: {os.path.join(out_dir, 'payload.json')}")
    print(f"phrases: {os.path.join(out_dir, 'phrases.json')} ({len(phrase_rows)} cụm)")
    if not MIN_MINUTES <= minutes <= MAX_MINUTES:
        print(f"warning: thời lượng {minutes:.2f} phút ngoài khoảng {MIN_MINUTES}-{MAX_MINUTES} phút")

    if rotated and not args.no_state:
        state.setdefault("history", []).append({
            "slug": slug, "A": voice_map["A"], "B": voice_map["B"],
            "script": os.path.basename(args.script), "minutes": round(minutes, 2),
        })
        save_state(state)


if __name__ == "__main__":
    main()
