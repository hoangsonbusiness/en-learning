import bcrypt from 'bcryptjs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { pool } from './mysql.js';
export { pool } from './mysql.js';
export type { DatabasePool } from './mysql.js';

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  let locked = false;
  try {
    const result = await client.query<{ acquired: number }>("SELECT GET_LOCK(CONCAT(DATABASE(), ':vstep_migrations'), 30) AS acquired");
    if (Number(result.rows[0]?.acquired) !== 1) throw new Error('Could not acquire migration lock.');
    locked = true;
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(191) PRIMARY KEY, applied_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)) ENGINE=InnoDB');
    const directory = path.resolve('db');
    for (const file of (await readdir(directory)).filter(f => f.startsWith('mysql-') && f.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM schema_migrations WHERE name = ?', [file])).rowCount) continue;
      const sql = await readFile(path.join(directory, file), 'utf8');
      // MySQL DDL commits implicitly. Each statement must be safe to rerun.
      for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await client.query(statement);
      await client.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
    }
  } finally {
    if (locked) await client.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':vstep_migrations'))").catch(() => undefined);
    client.release();
  }
}

async function ensureConfiguredAdmin(): Promise<void> {
  if (!config.adminEmail || !config.adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required while running migrations.');
  }
  if (config.adminPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD must contain at least 8 characters.');
  }

  const configuredUser = await pool.query<{ password_hash: string; role: 'guest' | 'admin' }>(
    'SELECT password_hash, role FROM app_users WHERE email = ?',
    [config.adminEmail],
  );
  const existing = configuredUser.rows[0];
  const passwordMatches = existing
    ? await bcrypt.compare(config.adminPassword, existing.password_hash)
    : false;

  if (existing?.role === 'admin' && passwordMatches) {
    await pool.query(
      `UPDATE app_users SET role = 'guest' WHERE role = 'admin' AND email <> ?`,
      [config.adminEmail],
    );
    return;
  }

  const passwordHash = passwordMatches
    ? existing.password_hash
    : await bcrypt.hash(config.adminPassword, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE app_users SET role = 'guest' WHERE role = 'admin' AND email <> ?`,
      [config.adminEmail],
    );
    await client.query(
      `
        INSERT INTO app_users (id, email, password_hash, role)
        VALUES (UUID(), ?, ?, 'admin')
        ON DUPLICATE KEY UPDATE password_hash = ?, role = 'admin'
      `,
      [config.adminEmail, passwordHash, passwordHash],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}


let schemaInitialization: Promise<void> | undefined;
// Serverless (api/index.ts) only needs the schema; the admin bootstrap below needs
// ADMIN_EMAIL/ADMIN_PASSWORD which production deliberately does not keep in env.
export function initializeSchema(): Promise<void> {
  if (!schemaInitialization) schemaInitialization = runMigrations().catch(error => { schemaInitialization = undefined; throw error; });
  return schemaInitialization;
}

let initialization: Promise<void> | undefined;
export function initializeDatabase(): Promise<void> {
  if (!initialization) initialization = (async () => {
    await runMigrations();
    await ensureConfiguredAdmin();
  })().catch(error => { initialization = undefined; throw error; });
  return initialization;
}
export async function closeDatabase(): Promise<void> { await pool.end(); }
