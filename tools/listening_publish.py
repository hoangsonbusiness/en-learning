#!/usr/bin/env python3
"""Publish a built listening episode: GitHub release + site API.

Steps (each is opt-in by flag, all default to running in order):
  1. release  — create release tag `listen-<slug>` and upload episode.mp3
                (re-uploading replaces the existing asset of the same name)
  2. episode  — POST build/<slug>/payload.json to /api/admin/listening
  3. phrases  — POST build/<slug>/phrases.json to /api/admin/vocabulary/import
                (only after the owner approved the text)

Usage:
    python3 tools/listening_publish.py build/office-monday-morning-01
    python3 tools/listening_publish.py build/x --release-only
    python3 tools/listening_publish.py build/x --site https://en-learning-beta.vercel.app \\
        --email admin@... --password ...

Auth: GITHUB_TOKEN is read from ~/.hermes/.env. Admin password may also come
from ADMIN_PASSWORD in the environment instead of --password.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.request
from typing import NoReturn

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_REPO = "hoangsonbusiness/en-learning"


def fail(message: str) -> NoReturn:
    sys.exit(f"error: {message}")


def load_env_file(path: str) -> dict[str, str]:
    values: dict[str, str] = {}
    if not os.path.exists(path):
        return values
    with open(path, encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def request_json(url: str, method: str = "GET", headers: dict[str, str] | None = None,
                 payload: dict | None = None, timeout: int = 60) -> tuple[int, dict | list | None]:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read().decode()
            return response.status, (json.loads(body) if body else None)
    except urllib.error.HTTPError as error:
        body = error.read().decode()
        try:
            parsed = json.loads(body) if body else None
        except json.JSONDecodeError:
            parsed = {"raw": body[:500]}
        return error.code, parsed


def github_upload(repo: str, token: str, slug: str, title: str, audio_path: str) -> str:
    api = f"https://api.github.com/repos/{repo}"
    auth = {"Authorization": f"token {token}"}
    tag = f"listen-{slug}"

    status, release = request_json(f"{api}/releases/tags/{tag}", headers=auth)
    if status == 404:
        status, release = request_json(f"{api}/releases", method="POST", headers=auth, payload={
            "tag_name": tag, "name": title, "draft": False, "prerelease": False,
            "body": "Listening episode audio (VSTEP Master).",
        })
        if status not in (200, 201):
            fail(f"tạo release lỗi {status}: {release}")
        print(f"release created: {tag}")
    elif status != 200:
        fail(f"đọc release lỗi {status}: {release}")
    else:
        print(f"release exists: {tag}")

    assert isinstance(release, dict)
    upload_url = re.sub(r"\{.*\}$", "", release["upload_url"])
    name = os.path.basename(audio_path)
    for asset in release.get("assets", []):
        if asset.get("name") == name:
            request_json(f"{api}/releases/assets/{asset['id']}", method="DELETE", headers=auth)
            print(f"removed old asset {name}")

    with open(audio_path, "rb") as handle:
        body = handle.read()
    req = urllib.request.Request(
        f"{upload_url}?name={name}", data=body, method="POST",
        headers={**auth, "Content-Type": "audio/mpeg", "Content-Length": str(len(body))},
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as response:
            asset = json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        fail(f"upload asset lỗi {error.code}: {error.read().decode()[:400]}")
    print(f"asset uploaded: {asset['browser_download_url']} ({len(body) / 1024:.0f} KB)")
    return asset["browser_download_url"]


class ApiSession:
    def __init__(self, site: str) -> None:
        self.site = site.rstrip("/")
        self.cookie = ""

    def call(self, path: str, method: str = "GET", payload: dict | None = None) -> tuple[int, dict | list | None]:
        headers = {"Origin": self.site, "Referer": self.site + "/"}
        if self.cookie:
            headers["Cookie"] = self.cookie
        status, body = request_json(self.site + path, method=method, headers=headers, payload=payload)
        return status, body

    def login(self, email: str, password: str) -> None:
        req = urllib.request.Request(
            self.site + "/api/auth/login", method="POST",
            data=json.dumps({"email": email, "password": password}).encode(),
        )
        req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req, timeout=60) as response:
            cookies = response.headers.get_all("Set-Cookie") or []
            if not cookies:
                fail("login không trả cookie phiên admin")
            self.cookie = "; ".join(part.split(";")[0] for part in cookies)
        print("admin login ok")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("build_dir", help="build/<slug>/ chứa payload.json + episode.mp3")
    parser.add_argument("--repo", default=DEFAULT_REPO)
    parser.add_argument("--release-only", action="store_true")
    parser.add_argument("--skip-release", action="store_true")
    parser.add_argument("--site", default=None, help="vd https://en-learning-beta.vercel.app")
    parser.add_argument("--email", default=None)
    parser.add_argument("--password", default=None)
    parser.add_argument("--import-phrases", action="store_true", help="chỉ bật sau khi owner approve nội dung")
    args = parser.parse_args()

    payload_path = os.path.join(args.build_dir, "payload.json")
    audio_path = os.path.join(args.build_dir, "episode.mp3")
    phrases_path = os.path.join(args.build_dir, "phrases.json")
    for path in (payload_path, audio_path):
        if not os.path.exists(path):
            fail(f"thiếu file: {path}")
    with open(payload_path, encoding="utf-8") as handle:
        payload = json.load(handle)

    if not args.skip_release:
        env = load_env_file(os.path.expanduser("~/.hermes/.env"))
        token = os.environ.get("GITHUB_TOKEN") or env.get("GITHUB_TOKEN", "")
        if not token:
            fail("không tìm thấy GITHUB_TOKEN (env hoặc ~/.hermes/.env)")
        url = github_upload(args.repo, token, payload["slug"], payload["title"], audio_path)
        if payload.get("audioUrl") != url:
            payload["audioUrl"] = url
            with open(payload_path, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, ensure_ascii=False, indent=2)
                handle.write("\n")
            print(f"payload.audioUrl -> {url}")

    if args.release_only or not args.site:
        print("done (release only)" if args.release_only else "done (local build, không đẩy lên site)")
        return

    email = args.email or os.environ.get("ADMIN_EMAIL", "")
    password = args.password or os.environ.get("ADMIN_PASSWORD", "")
    if not email or not password:
        fail("cần --email/--password (hoặc ADMIN_EMAIL/ADMIN_PASSWORD) để đăng nhập admin")

    api = ApiSession(args.site)
    api.login(email, password)

    # Link the episode to the vocabulary topic of the same name so the listening tab
    # follows the topic the learner picks (Flashcards / Dịch / Điền từ / Quiz / Nghe).
    status, topics = api.call("/api/topics")
    if status == 200 and isinstance(topics, dict):
        wanted = payload["topic"].strip().lower()
        match = next((t for t in topics.get("items", []) if str(t.get("name", "")).strip().lower() == wanted), None)
        if match:
            payload["topicId"] = match["id"]
            print(f"topicId -> {match['id']} ({match['name']})")
        else:
            print(f"warning: chưa có topic tên '{payload['topic']}' — import cụm từ trước để đồng bộ chủ đề")

    status, body = api.call("/api/admin/listening", method="POST", payload=payload)
    if status == 201:
        print(f"episode created: id={body['id']} lines={body['lineCount']}")  # type: ignore[index]
    elif status == 409:
        fail("slug đã tồn tại — đổi slug hoặc xoá bài cũ trước")
    else:
        fail(f"tạo episode lỗi {status}: {body}")

    if args.import_phrases:
        if not os.path.exists(phrases_path):
            fail(f"thiếu file: {phrases_path}")
        with open(phrases_path, encoding="utf-8") as handle:
            rows = json.load(handle)
        status, body = api.call("/api/admin/vocabulary/import", method="POST", payload=rows)
        if status not in (200, 201):
            fail(f"import cụm từ lỗi {status}: {body}")
        print(f"phrases imported: {body}")  # type: ignore[index]

    status, listing = api.call("/api/listening")
    if status == 200 and isinstance(listing, dict):
        slugs = [item["slug"] for item in listing.get("items", [])]
        print(f"verify: {len(slugs)} bài trên site, gồm {payload['slug']}: {payload['slug'] in slugs}")


if __name__ == "__main__":
    main()
