import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Readable } from 'node:stream';
import { clearSessionCookie, currentAdmin, requireAdmin, setSessionCookie } from './auth.js';
import { pool } from './db.js';
import { insertVocabularyRows, validateImportBody } from './import-vocabulary.js';
import {
  deleteEpisode, getEpisode, getEpisodeAudioSource, insertEpisode, listEpisodes, validateEpisodeBody,
} from './listening.js';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;

interface LoginAttempt {
  failures: number;
  expiresAt: number;
}

// Audio is stored on GitHub Releases; those URLs answer with
// `Content-Type: application/octet-stream` + attachment disposition and a cross-site
// redirect, which some browsers refuse to play inside <audio>. Streaming it through
// our own origin fixes playback and keeps Range support (seeking) working.
function proxyAudioUrl(id: number): string {
  return `/api/listening/${id}/audio`;
}

function withProxyAudio<T extends { id: number; audioUrl: string }>(episode: T): T {
  return { ...episode, audioUrl: proxyAudioUrl(episode.id) };
}

export function createApp() {
  const app = express();
  const loginAttempts = new Map<string, LoginAttempt>();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_request, response, next) => {
    try {
      await pool.query('SELECT 1');
      response.json({ status: 'ok', database: 'connected' });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/topics', async (_request, response, next) => {
    try {
      const result = await pool.query<{
        id: string;
        name: string;
        vocabulary_count: string;
      }>(
        `
          SELECT topic.id, topic.name, count(vocabulary.id) AS vocabulary_count
          FROM topics AS topic
          LEFT JOIN vocabulary_items AS vocabulary ON vocabulary.topic_id = topic.id
          GROUP BY topic.id, topic.name
          ORDER BY lower(topic.name), topic.id
        `,
      );
      response.json({
        items: result.rows.map((row) => ({
          id: Number(row.id),
          name: row.name,
          vocabularyCount: Number(row.vocabulary_count),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/vocabulary', async (request, response, next) => {
    try {
      const topicIdText = typeof request.query.topicId === 'string' ? request.query.topicId : '';
      const topicId = /^\d+$/.test(topicIdText) ? Number(topicIdText) : Number.NaN;
      if (!Number.isSafeInteger(topicId) || topicId <= 0) {
        response.status(400).json({ message: 'Vui lòng chọn một chủ đề hợp lệ.' });
        return;
      }
      const rawLimit = Number(request.query.limit || 250);
      const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 250) : 250;
      const rawAfter = typeof request.query.after === 'string' ? request.query.after : '0';
      const after = /^\d+$/.test(rawAfter) ? rawAfter : '0';
      const result = await pool.query<{
        id: string;
        english_text: string;
        vietnamese_meaning: string;
        note: string | null;
      }>(
        `
          SELECT id, english_text, vietnamese_meaning, note
          FROM vocabulary_items
          WHERE topic_id = ? AND id > ?
          ORDER BY id ASC
          LIMIT ?
        `,
        [topicId, after, limit],
      );
      const lastRow = result.rows.at(-1);
      response.json({
        items: result.rows.map((row) => ({
          id: Number(row.id),
          english: row.english_text,
          vietnamese: row.vietnamese_meaning,
          notes: row.note,
        })),
        nextCursor: result.rows.length === limit && lastRow ? lastRow.id : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/login', async (request, response, next) => {
    try {
      const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : '';
      const password = typeof request.body?.password === 'string' ? request.body.password : '';
      if (!email || !password) {
        response.status(400).json({ message: 'Vui lòng nhập email và mật khẩu.' });
        return;
      }

      const now = Date.now();
      const loginKey = `${request.ip || request.socket.remoteAddress || 'unknown'}|${email}`;
      if (loginAttempts.size >= 1_000 && !loginAttempts.has(loginKey)) {
        for (const [key, attempt] of loginAttempts) {
          if (attempt.expiresAt <= now) loginAttempts.delete(key);
        }
        if (loginAttempts.size >= 1_000) {
          response.status(429).json({ message: 'Hệ thống đang nhận quá nhiều lần đăng nhập.' });
          return;
        }
      }
      const previousAttempt = loginAttempts.get(loginKey);
      if (previousAttempt && previousAttempt.expiresAt <= now) {
        loginAttempts.delete(loginKey);
      } else if (previousAttempt && previousAttempt.failures >= MAX_LOGIN_FAILURES) {
        response.setHeader('Retry-After', Math.ceil((previousAttempt.expiresAt - now) / 1000));
        response.status(429).json({ message: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.' });
        return;
      }

      const result = await pool.query<{
        id: string;
        email: string;
        password_hash: string;
      }>(
        `SELECT id, email, password_hash FROM app_users WHERE email = ? AND role = 'admin'`,
        [email],
      );
      const user = result.rows[0];
      const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;
      if (!user || !passwordMatches) {
        const currentAttempt = loginAttempts.get(loginKey);
        loginAttempts.set(loginKey, {
          failures: (currentAttempt?.failures || 0) + 1,
          expiresAt: currentAttempt?.expiresAt || now + LOGIN_WINDOW_MS,
        });
        response.status(401).json({ message: 'Email hoặc mật khẩu không đúng.' });
        return;
      }

      loginAttempts.delete(loginKey);
      const session = { userId: user.id, email: user.email, role: 'admin' as const };
      setSessionCookie(response, session);
      response.json({ user: { email: session.email, role: session.role } });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/auth/me', async (request, response, next) => {
    try {
      const admin = await currentAdmin(request);
      if (!admin) {
        clearSessionCookie(response);
        response.json({ user: null });
        return;
      }
      response.json({ user: { email: admin.email, role: admin.role } });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/logout', (_request, response) => {
    clearSessionCookie(response);
    response.status(204).end();
  });

  app.post('/api/admin/vocabulary/import', requireAdmin, async (request, response, next) => {
    try {
      const validation = validateImportBody(request.body);
      if (validation.errors.length > 0) {
        response.status(422).json({ inserted: 0, errors: validation.errors });
        return;
      }

      const inserted = await insertVocabularyRows(pool, validation.rows);
      response.status(201).json({ inserted });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/listening', async (request, response, next) => {
    try {
      const rawTopic = request.query.topicId;
      const topicText = Array.isArray(rawTopic) ? rawTopic[0] : rawTopic;
      let topicId: number | null = null;
      if (typeof topicText === 'string' && topicText.trim() !== '') {
        if (!/^\d+$/.test(topicText.trim())) {
          response.status(400).json({ message: 'topicId không hợp lệ.' });
          return;
        }
        topicId = Number(topicText.trim());
      }
      const episodes = await listEpisodes(pool, topicId);
      response.json({ items: episodes.map(withProxyAudio) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/listening/:id/audio', async (request, response, next) => {
    const idText = request.params.id;
    const id = /^\d+$/.test(idText) ? Number(idText) : Number.NaN;
    if (!Number.isSafeInteger(id) || id <= 0) {
      response.status(400).json({ message: 'Bài nghe không hợp lệ.' });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);
    try {
      const source = await getEpisodeAudioSource(pool, id);
      if (!source) {
        response.status(404).json({ message: 'Không tìm thấy bài nghe.' });
        return;
      }
      const range = request.headers.range;
      const upstream = await fetch(source.audioUrl, {
        redirect: 'follow',
        signal: controller.signal,
        headers: range ? { Range: range } : undefined,
      });
      if (!upstream.ok && upstream.status !== 206) {
        response.status(502).json({ message: 'Không tải được audio của bài nghe.' });
        return;
      }
      response.status(upstream.status);
      response.setHeader('Content-Type', 'audio/mpeg');
      response.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      response.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') ?? 'bytes');
      for (const header of ['content-length', 'content-range'] as const) {
        const value = upstream.headers.get(header);
        if (value) response.setHeader(header, value);
      }
      if (!upstream.body) {
        response.end();
        return;
      }
      const body = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      request.once('close', () => {
        controller.abort();
        body.destroy();
      });
      body.on('error', () => response.destroy());
      body.pipe(response);
    } catch (error) {
      if (!response.headersSent) next(error);
      else response.destroy();
    } finally {
      clearTimeout(timeout);
    }
  });

  app.get('/api/listening/:id', async (request, response, next) => {
    try {
      const idText = request.params.id;
      const id = /^\d+$/.test(idText) ? Number(idText) : Number.NaN;
      if (!Number.isSafeInteger(id) || id <= 0) {
        response.status(400).json({ message: 'Bài nghe không hợp lệ.' });
        return;
      }
      const detail = await getEpisode(pool, id);
      if (!detail) {
        response.status(404).json({ message: 'Không tìm thấy bài nghe.' });
        return;
      }
      response.json({ ...detail, episode: withProxyAudio(detail.episode) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/listening', requireAdmin, async (request, response, next) => {
    try {
      const validation = validateEpisodeBody(request.body);
      if (!validation.episode) {
        response.status(422).json({ message: 'Dữ liệu bài nghe chưa hợp lệ.', issues: validation.issues });
        return;
      }
      const created = await insertEpisode(pool, validation.episode);
      response.status(201).json(created);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ER_DUP_ENTRY') {
        response.status(409).json({ message: 'Slug này đã tồn tại cho một bài nghe khác.' });
        return;
      }
      next(error);
    }
  });

  app.delete('/api/admin/listening/:id', requireAdmin, async (request, response, next) => {
    try {
      const idText = request.params.id;
      const id = /^\d+$/.test(idText) ? Number(idText) : Number.NaN;
      if (!Number.isSafeInteger(id) || id <= 0) {
        response.status(400).json({ message: 'Bài nghe không hợp lệ.' });
        return;
      }
      const deleted = await deleteEpisode(pool, id);
      if (!deleted) {
        response.status(404).json({ message: 'Không tìm thấy bài nghe.' });
        return;
      }
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (_request, response) => {
    response.status(404).json({ message: 'API endpoint không tồn tại.' });
  });

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    const errorType =
      error && typeof error === 'object' && 'type' in error
        ? (error as { type?: unknown }).type
        : undefined;
    if (errorType === 'entity.too.large') {
      response.status(413).json({
        message: 'Dữ liệu sau khi đọc từ Excel vượt quá giới hạn 3,5 MB mỗi lần import.',
      });
      return;
    }
    if (errorType === 'entity.parse.failed') {
      response.status(400).json({ message: 'JSON gửi lên không hợp lệ.' });
      return;
    }
    console.error(error);
    response.status(500).json({ message: 'Máy chủ gặp lỗi. Vui lòng thử lại.' });
  });

  return app;
}
