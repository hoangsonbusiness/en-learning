import assert from 'node:assert/strict';
import { pool, type DatabasePool } from '../server/mysql.js';
import { insertVocabularyRows } from '../server/import-vocabulary.js';
import { createApp } from '../server/app.js';
import request from 'supertest';
import { config } from '../server/config.js';
const connection = await pool.connect();
// All successful import writes remain inside this outer transaction and are rolled back.
const transactional = {
  ...pool,
  connect: async () => ({
    query: (sql: string, values?: unknown[]) =>
      ['BEGIN', 'COMMIT'].includes(sql) ? Promise.resolve({ rows: [], rowCount: 0 }) : connection.query(sql, values),
    release() {},
  }),
} as DatabasePool;
try {
  await connection.query('BEGIN');
  const topic = 'verify-' + crypto.randomUUID();
  const count = await insertVocabularyRows(transactional, [
    { excelRow: 2, topic, english: 'English', vietnamese: 'Tiếng Việt có dấu', notes: 'Unicode ✓' },
    { excelRow: 3, topic: topic.toUpperCase(), english: 'Second', vietnamese: 'Thứ hai', notes: null },
  ]);
  assert.equal(count, 2);
  assert.equal((await connection.query('SELECT id FROM topics WHERE name = ?', [topic])).rowCount, 1);
  const copied = await connection.query<{ vietnamese_meaning: string }>('SELECT vietnamese_meaning FROM vocabulary_items WHERE english_text = ? AND topic_id = (SELECT id FROM topics WHERE name = ?)', ['English', topic]);
  assert.equal(copied.rows[0]?.vietnamese_meaning, 'Tiếng Việt có dấu');
  await connection.query('ROLLBACK');
  assert.equal((await pool.query('SELECT id FROM topics WHERE name = ?', [topic])).rowCount, 0);
  await connection.query('BEGIN');
  await assert.rejects(insertVocabularyRows(transactional, [
    { excelRow: 2, topic, english: 'Valid', vietnamese: 'Hợp lệ', notes: null },
    { excelRow: 3, topic, english: 'Invalid', vietnamese: '', notes: null },
  ]));
  assert.equal((await pool.query('SELECT id FROM topics WHERE name = ?', [topic])).rowCount, 0);
  const app = createApp();
  await request(app).get('/api/health').expect(200);
  await request(app).get('/api/topics').expect(200);
  await request(app).get('/api/vocabulary').expect(400);
  await request(app).post('/api/admin/vocabulary/import').send({ rows: [] }).expect(401);
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: config.adminEmail, password: config.adminPassword }).expect(200);
  const session = await agent.get('/api/auth/me').expect(200);
  assert.equal(session.body.user?.role, 'admin');
  await agent.post('/api/admin/vocabulary/import').send({ rows: [] }).expect(422);
  await agent.post('/api/auth/logout').expect(204);
  const loggedOut = await agent.get('/api/auth/me').expect(200);
  assert.equal(loggedOut.body.user, null);
  console.log('Verified MySQL import, Unicode, topics, rollback, API, admin login/session/logout and authorization. No test rows retained.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Verification failed');
  process.exitCode = 1;
} finally {
  await connection.query('ROLLBACK').catch(() => undefined);
  connection.release();
  await pool.end();
}
