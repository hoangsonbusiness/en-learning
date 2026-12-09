import type { DatabasePool } from './db.js';

export interface ListeningLineInput {
  seq: number;
  speaker: 'A' | 'B';
  textEn: string;
  textVi: string;
  startMs: number;
  endMs: number;
}

export interface ListeningEpisodeInput {
  slug: string;
  title: string;
  topic: string;
  topicId: number | null;
  level: string;
  audioUrl: string;
  audioBytes: number | null;
  durationMs: number;
  lines: ListeningLineInput[];
}

export interface ListeningIssue {
  field: string;
  message: string;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;
const MAX_LINES = 400;
const MAX_DURATION_MS = 60 * 60 * 1000;
const MAX_TEXT = 1000;
const OVERLAP_TOLERANCE_MS = 250;

function trimmedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return null;
  return trimmed;
}

function integerValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function validateEpisodeBody(body: unknown): {
  episode: ListeningEpisodeInput | null;
  issues: ListeningIssue[];
} {
  const issues: ListeningIssue[] = [];
  const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  if (!payload) {
    return { episode: null, issues: [{ field: 'body', message: 'Dữ liệu bài nghe không hợp lệ.' }] };
  }

  const slug = typeof payload.slug === 'string' ? payload.slug.trim().toLowerCase() : '';
  if (!SLUG_PATTERN.test(slug)) {
    issues.push({ field: 'slug', message: 'Slug phải là chữ thường, số và dấu gạch nối (3-80 ký tự).' });
  }
  const title = trimmedString(payload.title, 200);
  if (!title) issues.push({ field: 'title', message: 'Tiêu đề bắt buộc, tối đa 200 ký tự.' });

  const topic = trimmedString(payload.topic, 100);
  if (!topic) issues.push({ field: 'topic', message: 'Chủ đề bắt buộc, tối đa 100 ký tự.' });

  let topicIdRaw: number | null = null;
  if (payload.topicId !== undefined && payload.topicId !== null) {
    const parsedTopicId = integerValue(payload.topicId);
    if (parsedTopicId === null || parsedTopicId <= 0) {
      issues.push({ field: 'topicId', message: 'topicId phải là số nguyên dương.' });
    } else {
      topicIdRaw = parsedTopicId;
    }
  }

  const level = payload.level === undefined ? 'A2-B1' : trimmedString(payload.level, 20);
  if (!level) issues.push({ field: 'level', message: 'Trình độ tối đa 20 ký tự.' });

  const audioUrl = typeof payload.audioUrl === 'string' ? payload.audioUrl.trim() : '';
  if (!audioUrl.startsWith('https://') || audioUrl.length > 500) {
    issues.push({ field: 'audioUrl', message: 'audioUrl phải là đường dẫn https, tối đa 500 ký tự.' });
  }

  const audioBytesRaw = payload.audioBytes === undefined || payload.audioBytes === null
    ? null
    : integerValue(payload.audioBytes);
  if (audioBytesRaw !== null && audioBytesRaw <= 0) {
    issues.push({ field: 'audioBytes', message: 'audioBytes phải là số dương.' });
  }

  const durationMs = integerValue(payload.durationMs);
  if (durationMs === null || durationMs <= 0 || durationMs > MAX_DURATION_MS) {
    issues.push({ field: 'durationMs', message: 'Thời lượng phải là số mili-giây dương, tối đa 60 phút.' });
  }

  const rawLines = Array.isArray(payload.lines) ? payload.lines : null;
  const lines: ListeningLineInput[] = [];
  if (!rawLines || rawLines.length === 0) {
    issues.push({ field: 'lines', message: 'Bài nghe phải có ít nhất 1 câu.' });
  } else if (rawLines.length > MAX_LINES) {
    issues.push({ field: 'lines', message: `Tối đa ${MAX_LINES} câu mỗi bài.` });
  } else {
    let previousEnd = -1;
    let maxSeq = 0;
    rawLines.forEach((raw, index) => {
      const at = `lines[${index}]`;
      const item = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
      if (!item) {
        issues.push({ field: at, message: 'Câu không hợp lệ.' });
        return;
      }
      const seq = integerValue(item.seq);
      const speaker = item.speaker === 'A' || item.speaker === 'B' ? item.speaker : null;
      const textEn = trimmedString(item.textEn, MAX_TEXT);
      const textVi = trimmedString(item.textVi, MAX_TEXT);
      const startMs = integerValue(item.startMs);
      const endMs = integerValue(item.endMs);

      if (seq === null || seq <= maxSeq) issues.push({ field: `${at}.seq`, message: 'seq phải tăng dần từ 1.' });
      else maxSeq = seq;
      if (!speaker) issues.push({ field: `${at}.speaker`, message: 'speaker phải là "A" hoặc "B".' });
      if (!textEn) issues.push({ field: `${at}.textEn`, message: `textEn bắt buộc, tối đa ${MAX_TEXT} ký tự.` });
      if (!textVi) issues.push({ field: `${at}.textVi`, message: `textVi bắt buộc, tối đa ${MAX_TEXT} ký tự.` });
      if (startMs === null || endMs === null || startMs < 0 || endMs <= startMs) {
        issues.push({ field: `${at}.timing`, message: 'Mốc thời gian không hợp lệ (endMs phải lớn hơn startMs).' });
      } else {
        if (durationMs !== null && endMs > durationMs + 1000) {
          issues.push({ field: `${at}.endMs`, message: 'Câu vượt quá thời lượng audio.' });
        }
        if (previousEnd >= 0 && startMs < previousEnd - OVERLAP_TOLERANCE_MS) {
          issues.push({ field: `${at}.startMs`, message: 'Câu bị chồng lên câu trước.' });
        }
        previousEnd = endMs;
        lines.push({ seq: seq ?? 0, speaker: speaker ?? 'A', textEn: textEn ?? '', textVi: textVi ?? '', startMs, endMs });
      }
    });
  }

  if (issues.length > 0) return { episode: null, issues };
  return {
    episode: {
      slug,
      title: title as string,
      topic: topic as string,
      topicId: topicIdRaw,
      level: level as string,
      audioUrl,
      audioBytes: audioBytesRaw,
      durationMs: durationMs as number,
      lines,
    },
    issues: [],
  };
}

export interface ListeningEpisodeSummary {
  id: number;
  slug: string;
  title: string;
  topic: string;
  topicId: number | null;
  level: string;
  audioUrl: string;
  audioBytes: number | null;
  durationMs: number;
  lineCount: number;
  createdAt: string;
}

export interface ListeningLine {
  id: number;
  seq: number;
  speaker: 'A' | 'B';
  english: string;
  vietnamese: string;
  startMs: number;
  endMs: number;
}

export async function insertEpisode(
  database: DatabasePool,
  episode: ListeningEpisodeInput,
): Promise<{ id: number; lineCount: number }> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    // Link to the vocabulary topic row so the listening tab can follow the selected topic.
    let topicId = episode.topicId;
    if (topicId === null) {
      const topicRow = await client.query<{ id: string }>(
        'SELECT id FROM topics WHERE LOWER(name) = LOWER(?) LIMIT 1',
        [episode.topic],
      );
      topicId = topicRow.rows[0] ? Number(topicRow.rows[0].id) : null;
    }
    await client.query(
      `INSERT INTO listening_episodes (slug, title, topic, topic_id, level, audio_url, audio_bytes, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [episode.slug, episode.title, episode.topic, topicId, episode.level, episode.audioUrl,
       episode.audioBytes, episode.durationMs],
    );
    // mysql2 returns a ResultSetHeader (no rows) for INSERT, so read the id from the same connection.
    const idResult = await client.query<{ id: string }>('SELECT LAST_INSERT_ID() AS id');
    const id = Number(idResult.rows[0]?.id ?? 0);
    if (!id) throw new Error('Unable to read inserted episode id.');
    for (let offset = 0; offset < episode.lines.length; offset += 200) {
      const batch = episode.lines.slice(offset, offset + 200);
      await client.query(
        `INSERT INTO listening_lines (episode_id, seq, speaker, text_en, text_vi, start_ms, end_ms)
         VALUES ${batch.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
        batch.flatMap((line) => [id, line.seq, line.speaker, line.textEn, line.textVi, line.startMs, line.endMs]),
      );
    }
    await client.query('COMMIT');
    return { id, lineCount: episode.lines.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listEpisodes(
  database: DatabasePool,
  topicId: number | null = null,
): Promise<ListeningEpisodeSummary[]> {
  const result = await database.query<{
    id: string; slug: string; title: string; topic: string; topic_id: string | null; level: string;
    audio_url: string; audio_bytes: number | string | null; duration_ms: string;
    line_count: string; created_at: Date | string;
  }>(
    `SELECT episode.id, episode.slug, episode.title, episode.topic, episode.topic_id, episode.level,
            episode.audio_url, episode.audio_bytes, episode.duration_ms,
            count(line.id) AS line_count, episode.created_at
     FROM listening_episodes AS episode
     LEFT JOIN listening_lines AS line ON line.episode_id = episode.id
     WHERE episode.published = 1
       AND (? IS NULL
            OR episode.topic_id = ?
            OR (episode.topic_id IS NULL AND LOWER(episode.topic) = (SELECT LOWER(name) FROM topics WHERE id = ?)))
     GROUP BY episode.id, episode.slug, episode.title, episode.topic, episode.topic_id, episode.level,
              episode.audio_url, episode.audio_bytes, episode.duration_ms, episode.created_at
     ORDER BY episode.created_at DESC, episode.id DESC`,
    [topicId, topicId, topicId],
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    topic: row.topic,
    topicId: row.topic_id === null ? null : Number(row.topic_id),
    level: row.level,
    audioUrl: row.audio_url,
    audioBytes: row.audio_bytes === null ? null : Number(row.audio_bytes),
    durationMs: Number(row.duration_ms),
    lineCount: Number(row.line_count),
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function getEpisode(
  database: DatabasePool,
  id: number,
): Promise<{ episode: ListeningEpisodeSummary; lines: ListeningLine[] } | null> {
  const episodeResult = await database.query<{
    id: string; slug: string; title: string; topic: string; topic_id: string | null; level: string;
    audio_url: string; audio_bytes: number | string | null; duration_ms: string; created_at: Date | string;
  }>(
    `SELECT id, slug, title, topic, topic_id, level, audio_url, audio_bytes, duration_ms, created_at
     FROM listening_episodes WHERE id = ? AND published = 1`,
    [id],
  );
  const row = episodeResult.rows[0];
  if (!row) return null;

  const linesResult = await database.query<{
    id: string; seq: string; speaker: 'A' | 'B'; text_en: string; text_vi: string;
    start_ms: string; end_ms: string;
  }>(
    `SELECT id, seq, speaker, text_en, text_vi, start_ms, end_ms
     FROM listening_lines WHERE episode_id = ? ORDER BY seq ASC`,
    [id],
  );

  return {
    episode: {
      id: Number(row.id),
      slug: row.slug,
      title: row.title,
      topic: row.topic,
      topicId: row.topic_id === null ? null : Number(row.topic_id),
      level: row.level,
      audioUrl: row.audio_url,
      audioBytes: row.audio_bytes === null ? null : Number(row.audio_bytes),
      durationMs: Number(row.duration_ms),
      lineCount: linesResult.rows.length,
      createdAt: new Date(row.created_at).toISOString(),
    },
    lines: linesResult.rows.map((line) => ({
      id: Number(line.id),
      seq: Number(line.seq),
      speaker: line.speaker,
      english: line.text_en,
      vietnamese: line.text_vi,
      startMs: Number(line.start_ms),
      endMs: Number(line.end_ms),
    })),
  };
}

export async function getEpisodeAudioSource(
  database: DatabasePool,
  id: number,
): Promise<{ audioUrl: string; audioBytes: number | null } | null> {
  const result = await database.query<{ audio_url: string; audio_bytes: number | string | null }>(
    'SELECT audio_url, audio_bytes FROM listening_episodes WHERE id = ? AND published = 1',
    [id],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    audioUrl: row.audio_url,
    audioBytes: row.audio_bytes === null ? null : Number(row.audio_bytes),
  };
}

export async function deleteEpisode(database: DatabasePool, id: number): Promise<boolean> {
  const result = await database.query('DELETE FROM listening_episodes WHERE id = ?', [id]);
  return result.rowCount > 0;
}
