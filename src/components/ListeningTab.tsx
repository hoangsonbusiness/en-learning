import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Headphones, Loader2, Pause, Play, Repeat1, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { fetchListeningEpisode, fetchListeningEpisodes } from '../lib/api';
import type { ListeningEpisodeDetail, ListeningEpisodeSummary, ListeningLine } from '../types';
import { Card } from './Card';

const SPEEDS = [0.75, 0.9, 1, 1.1, 1.25];

function formatTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function findLineIndex(lines: ListeningLine[], timeMs: number): number {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (timeMs >= line.startMs && timeMs < line.endMs) return index;
  }
  return -1;
}

export function ListeningTab({ topicId }: { topicId?: number | null }) {
  const [episodes, setEpisodes] = useState<ListeningEpisodeSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ListeningEpisodeDetail | null>(null);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [isListLoading, setIsListLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loopLine, setLoopLine] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [currentMs, setCurrentMs] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const loopAnchorRef = useRef(-1);

  const lines = detail?.lines ?? [];
  const activeLine = activeIndex >= 0 ? lines[activeIndex] : null;

  useEffect(() => {
    let current = true;
    setIsListLoading(true);
    setListError('');
    fetchListeningEpisodes(topicId)
      .then((items) => {
        if (!current) return;
        setEpisodes(items);
        setSelectedId((previous) => (items.some((item) => item.id === previous) ? previous : items[0]?.id ?? null));
      })
      .catch(() => {
        if (current) setListError('Không tải được danh sách bài nghe.');
      })
      .finally(() => {
        if (current) setIsListLoading(false);
      });
    return () => {
      current = false;
    };
  }, [topicId]);

  useEffect(() => {
    if (selectedId === null) return;
    let current = true;
    setIsDetailLoading(true);
    setDetailError('');
    setDetail(null);
    setActiveIndex(-1);
    loopAnchorRef.current = -1;
    setCurrentMs(0);
    setIsPlaying(false);
    fetchListeningEpisode(selectedId)
      .then((data) => {
        if (!current) return;
        setDetail(data);
      })
      .catch(() => {
        if (current) setDetailError('Không tải được bài nghe này.');
      })
      .finally(() => {
        if (current) setIsDetailLoading(false);
      });
    return () => {
      current = false;
    };
  }, [selectedId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = speed;
  }, [speed, detail]);

  const seekTo = useCallback((ms: number, play = true) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, ms / 1000);
    setCurrentMs(ms);
    const target = findLineIndex(lines, ms);
    if (target >= 0) {
      loopAnchorRef.current = target;
      setActiveIndex(target);
    }
    if (play) {
      void audio.play().catch(() => setIsPlaying(false));
    }
  }, [lines]);

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const timeMs = audio.currentTime * 1000;
    setCurrentMs(timeMs);
    const index = findLineIndex(lines, timeMs);
    if (index >= 0) {
      setActiveIndex(index);
      if (autoScroll && lineRefs.current[index]) {
        lineRefs.current[index]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  };

  // Loop one line: poll while enabled so we cut at the exact end, not at the next timeupdate.
  useEffect(() => {
    if (!loopLine) return;
    if (loopAnchorRef.current < 0) loopAnchorRef.current = activeIndex >= 0 ? activeIndex : 0;
    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      const line = lines[loopAnchorRef.current];
      if (!audio || !line || audio.paused) return;
      if (audio.currentTime * 1000 >= line.endMs - 30) {
        audio.currentTime = line.startMs / 1000;
        setCurrentMs(line.startMs);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [loopLine, lines, activeIndex]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  };

  const stepLine = (direction: -1 | 1) => {
    if (lines.length === 0) return;
    const base = activeIndex >= 0 ? activeIndex : 0;
    const next = Math.min(Math.max(base + direction, 0), lines.length - 1);
    seekTo(lines[next].startMs);
  };

  const replayLine = () => {
    if (activeLine) seekTo(activeLine.startMs);
  };

  const selectedEpisode = useMemo(
    () => episodes.find((episode) => episode.id === selectedId) ?? null,
    [episodes, selectedId],
  );

  if (isListLoading) {
    return (
      <div className="bg-white rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center font-black text-xl">
        <Loader2 className="w-6 h-6 animate-spin inline mr-2" /> Đang tải bài nghe...
      </div>
    );
  }

  if (listError) {
    return (
      <div className="bg-pink-200 rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center font-black">
        {listError}
      </div>
    );
  }

  if (episodes.length === 0) {
    return (
      <div className="bg-yellow-100 rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center font-bold">
        {topicId
          ? 'Chủ đề này chưa có bài nghe. Bài mới sẽ xuất hiện ở đây sau khi được duyệt.'
          : 'Chưa có bài nghe nào. Bài podcast đầu tiên sẽ xuất hiện ở đây sau khi được duyệt.'}
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px,1fr]">
      <Card className="lg:sticky lg:top-4 self-start">
        <h3 className="font-black text-lg uppercase mb-4 flex items-center gap-2">
          <Headphones className="w-5 h-5 stroke-[3]" /> Bài nghe
        </h3>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {episodes.map((episode) => {
            const isActive = episode.id === selectedId;
            return (
              <button
                key={episode.id}
                type="button"
                onClick={() => setSelectedId(episode.id)}
                className={`w-full text-left rounded-xl border-[3px] border-slate-900 px-3 py-3 transition-all ${
                  isActive
                    ? 'bg-orange-300 shadow-none translate-y-[2px]'
                    : 'bg-white shadow-[3px_3px_0_0_#0f172a] hover:translate-y-0.5 hover:shadow-[2px_2px_0_0_#0f172a]'
                }`}
              >
                <span className="block font-black text-sm leading-snug">{episode.title}</span>
                <span className="mt-1 block text-xs font-bold text-slate-600">
                  {episode.topic} · {formatTime(episode.durationMs)} · {episode.lineCount} câu
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="min-w-0">
        {isDetailLoading && (
          <div className="bg-white rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-8 text-center font-black">
            <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Đang tải nội dung...
          </div>
        )}

        {detailError && (
          <div className="bg-pink-200 rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-8 text-center font-black">
            {detailError}
          </div>
        )}

        {detail && (
          <div className="space-y-5">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-violet-700">
                    {detail.episode.topic} · {detail.episode.level}
                  </p>
                  <h2 className="font-black text-2xl mt-1">{detail.episode.title}</h2>
                </div>
                <span className="text-sm font-black bg-cyan-200 border-2 border-slate-900 rounded-lg px-3 py-1">
                  {detail.lines.length} câu
                </span>
              </div>

              <audio
                ref={audioRef}
                src={detail.episode.audioUrl}
                preload="metadata"
                onTimeUpdate={handleTimeUpdate}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                className="w-full mt-4"
                controls
              />

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex items-center gap-2 rounded-xl border-[3px] border-slate-900 bg-orange-300 px-4 py-2 font-black shadow-[3px_3px_0_0_#0f172a] hover:translate-y-0.5 hover:shadow-[2px_2px_0_0_#0f172a] transition-all"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'Dừng' : 'Phát'}
                </button>
                <button
                  type="button"
                  onClick={() => stepLine(-1)}
                  className="rounded-xl border-[3px] border-slate-900 bg-white p-2 shadow-[3px_3px_0_0_#0f172a]"
                  title="Câu trước"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepLine(1)}
                  className="rounded-xl border-[3px] border-slate-900 bg-white p-2 shadow-[3px_3px_0_0_#0f172a]"
                  title="Câu kế"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={replayLine}
                  className="rounded-xl border-[3px] border-slate-900 bg-white p-2 shadow-[3px_3px_0_0_#0f172a]"
                  title="Nghe lại câu hiện tại"
                >
                  <Repeat1 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLoopLine((value) => !value)}
                  className={`rounded-xl border-[3px] border-slate-900 px-3 py-2 font-black text-sm shadow-[3px_3px_0_0_#0f172a] ${
                    loopLine ? 'bg-lime-300' : 'bg-white'
                  }`}
                >
                  Lặp câu
                </button>
                <label className="flex items-center gap-2 ml-auto text-sm font-black">
                  <Volume2 className="w-4 h-4" />
                  <select
                    value={speed}
                    onChange={(event) => setSpeed(Number(event.target.value))}
                    className="rounded-lg border-[3px] border-slate-900 bg-white px-2 py-1 font-black"
                  >
                    {SPEEDS.map((value) => (
                      <option key={value} value={value}>
                        {value}x
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm font-black">
                  <input
                    type="checkbox"
                    checked={autoScroll}
                    onChange={(event) => setAutoScroll(event.target.checked)}
                    className="w-4 h-4 accent-slate-900"
                  />
                  Tự cuộn
                </label>
                <span className="font-black text-sm bg-slate-900 text-white rounded-lg px-3 py-1 ml-auto">
                  {formatTime(currentMs)} / {formatTime(detail.episode.durationMs)}
                </span>
              </div>
            </Card>

            <Card>
              <h3 className="font-black uppercase text-lg mb-4">Transcript</h3>
              <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-2">
                {detail.lines.map((line, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <button
                      key={line.id}
                      ref={(node) => {
                        lineRefs.current[index] = node;
                      }}
                      type="button"
                      onClick={() => seekTo(line.startMs)}
                      className={`w-full text-left rounded-xl border-[3px] px-3 py-2 transition-all ${
                        isActive
                          ? 'border-slate-900 bg-yellow-200 shadow-[3px_3px_0_0_#0f172a]'
                          : 'border-transparent hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-[11px] font-black uppercase text-slate-500">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full border-2 border-slate-900 ${
                            line.speaker === 'A' ? 'bg-cyan-300' : 'bg-pink-300'
                          }`}
                        >
                          {line.speaker}
                        </span>
                        <span>{formatTime(line.startMs)}</span>
                      </div>
                      <p className="mt-1 font-bold text-slate-900 leading-snug">{line.english}</p>
                      <p className="text-sm text-slate-600 italic leading-snug">{line.vietnamese}</p>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
