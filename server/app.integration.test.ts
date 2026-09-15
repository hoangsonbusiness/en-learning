import request from 'supertest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import vercelHandler from '../api/index';
import { createApp } from './app';
import { config } from './config';
import { closeDatabase, initializeDatabase, pool } from './db';
import { insertVocabularyRows } from './import-vocabulary';

const app = createApp();
const testPrefix = `__integration_${Date.now()}_`;

function vercelAdapter(requestMessage: IncomingMessage, response: ServerResponse): void {
  const url = new URL(requestMessage.url || '/', 'http://localhost');
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams) {
    const current = query[key];
    query[key] = current == null ? value : Array.isArray(current) ? [...current, value] : [current, value];
  }
  vercelHandler(Object.assign(requestMessage, { query }), response);
}

async function vocabularyCount(): Promise<number> {
  const result = await pool.query<{ count: string }>('SELECT count(*) FROM public.vocabulary_items');
  return Number(result.rows[0].count);
}

async function findTopicId(name: string): Promise<number> {
  const result = await pool.query<{ id: string }>(
    'SELECT id FROM public.topics WHERE lower(name) = lower($1)',
    [name],
  );
  if (!result.rows[0]) throw new Error(`Topic not found: ${name}`);
  return Number(result.rows[0].id);
}

async function loginAsAdmin() {
  const agent = request.agent(app);
  await agent
    .post('/api/auth/login')
    .send({ email: config.adminEmail, password: config.adminPassword })
    .expect(200);
  return agent;
}

beforeAll(async () => {
  await initializeDatabase();
});

afterEach(async () => {
  await pool.query('DELETE FROM public.vocabulary_items WHERE english_text LIKE $1', [`${testPrefix}%`]);
  await pool.query('DELETE FROM public.topics WHERE name LIKE $1', [`${testPrefix}%`]);
});

afterAll(async () => {
  await closeDatabase();
});

describe.sequential('local API with PostgreSQL', () => {
  it('lists public topics with their vocabulary counts', async () => {
    const response = await request(app).get('/api/topics').expect(200);
    expect(response.body.items).toContainEqual(
      expect.objectContaining({ name: 'Education', vocabularyCount: 20 }),
    );
    expect(response.body.items[0]).toEqual(
      expect.objectContaining({ id: expect.any(Number), name: expect.any(String) }),
    );
  });

  it('requires a valid topic before returning vocabulary', async () => {
    await request(app).get('/api/vocabulary').expect(400);
    await request(app).get('/api/vocabulary').query({ topicId: 'invalid' }).expect(400);
    await request(app).get('/api/vocabulary').query({ topicId: 0 }).expect(400);
  });

  it('lets a guest read only the selected topic without exposing account data', async () => {
    const educationId = await findTopicId('Education');
    const response = await request(app)
      .get('/api/vocabulary')
      .query({ topicId: educationId })
      .expect(200);
    expect(response.body.items.length).toBeGreaterThanOrEqual(20);
    expect(response.body.items[0]).toEqual(
      expect.objectContaining({ english: "How's everything going?", vietnamese: 'Mọi việc thế nào rồi?' }),
    );
    expect(JSON.stringify(response.body)).not.toContain('password_hash');
  });

  it('never mixes vocabulary from different topics', async () => {
    const firstTopic = `${testPrefix}Education`;
    const secondTopic = `${testPrefix}Environment`;
    await insertVocabularyRows(pool, [
      {
        excelRow: 2,
        topic: firstTopic,
        english: `${testPrefix}education-only`,
        vietnamese: 'chỉ giáo dục',
        notes: null,
      },
      {
        excelRow: 3,
        topic: secondTopic,
        english: `${testPrefix}environment-only`,
        vietnamese: 'chỉ môi trường',
        notes: null,
      },
    ]);

    const firstResponse = await request(app)
      .get('/api/vocabulary')
      .query({ topicId: await findTopicId(firstTopic) })
      .expect(200);
    expect(firstResponse.body.items.map((item: { english: string }) => item.english)).toEqual([
      `${testPrefix}education-only`,
    ]);

    const secondResponse = await request(app)
      .get('/api/vocabulary')
      .query({ topicId: await findTopicId(secondTopic) })
      .expect(200);
    expect(secondResponse.body.items.map((item: { english: string }) => item.english)).toEqual([
      `${testPrefix}environment-only`,
    ]);
  });

  it('routes the Vercel catch-all function back into the Express API', async () => {
    const response = await request(vercelAdapter)
      .get('/api/index')
      .query({ __api_path: 'health' })
      .expect(200);
    expect(response.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('paginates vocabulary with a stable id cursor inside one topic', async () => {
    const topic = `${testPrefix}Pagination`;
    const baseline = await pool.query<{ id: string }>(
      'SELECT coalesce(max(id), 0)::text AS id FROM public.vocabulary_items',
    );
    await insertVocabularyRows(pool, [
      {
        excelRow: 2,
        topic,
        english: `${testPrefix}page-one`,
        vietnamese: 'một',
        notes: null,
      },
      {
        excelRow: 3,
        topic,
        english: `${testPrefix}page-two`,
        vietnamese: 'hai',
        notes: null,
      },
    ]);
    const topicId = await findTopicId(topic);

    const first = await request(app)
      .get('/api/vocabulary')
      .query({ topicId, after: baseline.rows[0].id, limit: 1 })
      .expect(200);
    expect(first.body.items.map((item: { english: string }) => item.english)).toEqual([
      `${testPrefix}page-one`,
    ]);
    expect(first.body.nextCursor).toBeTruthy();

    const second = await request(app)
      .get('/api/vocabulary')
      .query({ topicId, after: first.body.nextCursor, limit: 1 })
      .expect(200);
    expect(second.body.items.map((item: { english: string }) => item.english)).toEqual([
      `${testPrefix}page-two`,
    ]);
  });

  it('rejects guest imports', async () => {
    const before = await vocabularyCount();
    await request(app)
      .post('/api/admin/vocabulary/import')
      .send({
        rows: [
          {
            excelRow: 2,
            topic: `${testPrefix}Guest`,
            english: `${testPrefix}guest`,
            vietnamese: 'không được thêm',
            notes: null,
          },
        ],
      })
      .expect(401);
    expect(await vocabularyCount()).toBe(before);
  });

  it('rejects a wrong password without creating a session cookie', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: 'definitely-wrong' })
      .expect(401);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('logs in the admin with a protected cookie and exposes the admin session', async () => {
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    const cookie = login.headers['set-cookie']?.[0] || '';
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');

    const session = await agent.get('/api/auth/me').expect(200);
    expect(session.body.user).toEqual({ email: config.adminEmail, role: 'admin' });
  });

  it('returns the exact missing-topic row and inserts nothing from the request', async () => {
    const agent = await loginAsAdmin();
    const before = await vocabularyCount();

    const response = await agent
      .post('/api/admin/vocabulary/import')
      .send({
        rows: [
          {
            excelRow: 2,
            topic: `${testPrefix}Validation`,
            english: `${testPrefix}before`,
            vietnamese: 'hợp lệ',
            notes: null,
          },
          {
            excelRow: 4,
            topic: '',
            english: `${testPrefix}invalid`,
            vietnamese: 'hợp lệ',
            notes: null,
          },
          {
            excelRow: 5,
            topic: `${testPrefix}Validation`,
            english: `${testPrefix}after`,
            vietnamese: 'hợp lệ',
            notes: null,
          },
        ],
      })
      .expect(422);

    expect(response.body.inserted).toBe(0);
    expect(response.body.errors).toContainEqual({
      row: 4,
      column: 'Chủ đề',
      code: 'REQUIRED',
      message: 'Không được để trống.',
    });
    expect(await vocabularyCount()).toBe(before);
  });

  it('inserts valid rows, creates one case-insensitive topic, and preserves null notes', async () => {
    const agent = await loginAsAdmin();
    const before = await vocabularyCount();
    const topic = `${testPrefix}Case Topic`;

    const response = await agent
      .post('/api/admin/vocabulary/import')
      .send({
        rows: [
          {
            excelRow: 2,
            topic,
            english: `${testPrefix}one`,
            vietnamese: 'một',
            notes: 'ghi chú',
          },
          {
            excelRow: 3,
            topic: topic.toLowerCase(),
            english: `${testPrefix}two`,
            vietnamese: 'hai',
            notes: null,
          },
        ],
      })
      .expect(201);

    expect(response.body).toEqual({ inserted: 2 });
    expect(await vocabularyCount()).toBe(before + 2);
    const saved = await pool.query<{
      english_text: string;
      note: string | null;
      topic_name: string;
    }>(
      `
        SELECT vocabulary.english_text, vocabulary.note, topic.name AS topic_name
        FROM public.vocabulary_items AS vocabulary
        JOIN public.topics AS topic ON topic.id = vocabulary.topic_id
        WHERE vocabulary.english_text LIKE $1
        ORDER BY vocabulary.english_text
      `,
      [`${testPrefix}%`],
    );
    expect(saved.rows).toEqual([
      { english_text: `${testPrefix}one`, note: 'ghi chú', topic_name: topic },
      { english_text: `${testPrefix}two`, note: null, topic_name: topic },
    ]);
    const topicCount = await pool.query<{ count: string }>(
      'SELECT count(*) FROM public.topics WHERE lower(name) = lower($1)',
      [topic],
    );
    expect(Number(topicCount.rows[0].count)).toBe(1);
  });

  it('rolls back both vocabulary and a newly-created topic when PostgreSQL rejects a row', async () => {
    const before = await vocabularyCount();
    const topic = `${testPrefix}Database Rollback`;

    await expect(
      insertVocabularyRows(pool, [
        {
          excelRow: 2,
          topic,
          english: `${testPrefix}db-before`,
          vietnamese: 'hợp lệ',
          notes: null,
        },
        {
          excelRow: 3,
          topic,
          english: `${testPrefix}db-invalid`,
          vietnamese: '',
          notes: null,
        },
      ]),
    ).rejects.toThrow();

    expect(await vocabularyCount()).toBe(before);
    const partialRows = await pool.query(
      'SELECT 1 FROM public.vocabulary_items WHERE english_text LIKE $1',
      [`${testPrefix}db-%`],
    );
    expect(partialRows.rowCount).toBe(0);
    const partialTopic = await pool.query('SELECT 1 FROM public.topics WHERE lower(name) = lower($1)', [
      topic,
    ]);
    expect(partialTopic.rowCount).toBe(0);
  });

  it('invalidates the admin cookie on logout', async () => {
    const agent = await loginAsAdmin();
    await agent.post('/api/auth/logout').expect(204);
    await agent
      .post('/api/admin/vocabulary/import')
      .send({
        rows: [
          {
            excelRow: 2,
            topic: `${testPrefix}Logout`,
            english: `${testPrefix}logout`,
            vietnamese: 'bị chặn',
            notes: null,
          },
        ],
      })
      .expect(401);
  });

  it('stores a required topic foreign key without import-storage tables', async () => {
    const columns = await pool.query<{ column_name: string; is_nullable: string }>(`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'vocabulary_items'
      ORDER BY ordinal_position
    `);
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'english_text',
      'vietnamese_meaning',
      'note',
      'created_at',
      'topic_id',
    ]);
    expect(columns.rows.find((row) => row.column_name === 'topic_id')?.is_nullable).toBe('NO');

    const foreignKey = await pool.query<{ target_table: string }>(`
      SELECT confrelid::regclass::text AS target_table
      FROM pg_constraint
      WHERE conrelid = 'public.vocabulary_items'::regclass
        AND conname = 'vocabulary_items_topic_id_fkey'
    `);
    expect(foreignKey.rows).toEqual([{ target_table: 'topics' }]);

    const unwantedTables = await pool.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('import_jobs', 'import_batches', 'import_staging', 'import_errors')
    `);
    expect(unwantedTables.rows).toEqual([]);
  });

  it('enables RLS and removes Data API roles from every private app table', async () => {
    const security = await pool.query<{
      table_name: string;
      rls_enabled: boolean;
      anon_select: boolean;
      authenticated_select: boolean;
    }>(`
      SELECT
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled,
        has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
        has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname IN ('vocabulary_items', 'topics', 'app_users', 'schema_migrations')
      ORDER BY c.relname
    `);

    expect(security.rows).toEqual([
      {
        table_name: 'app_users',
        rls_enabled: true,
        anon_select: false,
        authenticated_select: false,
      },
      {
        table_name: 'schema_migrations',
        rls_enabled: true,
        anon_select: false,
        authenticated_select: false,
      },
      {
        table_name: 'topics',
        rls_enabled: true,
        anon_select: false,
        authenticated_select: false,
      },
      {
        table_name: 'vocabulary_items',
        rls_enabled: true,
        anon_select: false,
        authenticated_select: false,
      },
    ]);
  });

  it('returns 413 instead of 500 when an import payload exceeds the JSON limit', async () => {
    const response = await request(app)
      .post('/api/admin/vocabulary/import')
      .send({ padding: 'x'.repeat(4_300_000) })
      .expect(413);
    expect(response.body.message).toContain('3,5 MB');
  });

  it('throttles repeated login failures', async () => {
    const unknownEmail = `${Date.now()}@example.invalid`;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: unknownEmail, password: 'wrong-password' })
        .expect(401);
    }
    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: unknownEmail, password: 'wrong-password' })
      .expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });
});
