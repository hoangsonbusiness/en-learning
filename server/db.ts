import bcrypt from 'bcryptjs';
import { attachDatabasePool } from '@vercel/functions';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.isProduction ? 3 : 8,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
  allowExitOnIdle: process.env.NODE_ENV === 'test',
  ssl: config.databaseSsl
    ? { ca: config.databaseCaCertificate, rejectUnauthorized: true }
    : undefined,
});

if (process.env.VERCEL) attachDatabasePool(pool);

let initialization: Promise<void> | undefined;

async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [845_221_907]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const migrationsDirectory = path.resolve(process.cwd(), 'db', 'migrations');
    const migrationFiles = (await readdir(migrationsDirectory))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const migrationFile of migrationFiles) {
      const alreadyApplied = await client.query(
        'SELECT 1 FROM public.schema_migrations WHERE name = $1',
        [migrationFile],
      );
      if (alreadyApplied.rowCount) continue;

      const sql = await readFile(path.join(migrationsDirectory, migrationFile), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.schema_migrations (name) VALUES ($1)', [
          migrationFile,
        ]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [845_221_907]).catch(() => undefined);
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
    'SELECT password_hash, role FROM public.app_users WHERE email = $1',
    [config.adminEmail],
  );
  const existing = configuredUser.rows[0];
  const passwordMatches = existing
    ? await bcrypt.compare(config.adminPassword, existing.password_hash)
    : false;

  if (existing?.role === 'admin' && passwordMatches) {
    await pool.query(
      `UPDATE public.app_users SET role = 'guest' WHERE role = 'admin' AND email <> $1`,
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
      `UPDATE public.app_users SET role = 'guest' WHERE role = 'admin' AND email <> $1`,
      [config.adminEmail],
    );
    await client.query(
      `
        INSERT INTO public.app_users (email, password_hash, role)
        VALUES ($1, $2, 'admin')
        ON CONFLICT (email) DO UPDATE
          SET password_hash = EXCLUDED.password_hash,
              role = 'admin'
      `,
      [config.adminEmail, passwordHash],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function initializeDatabase(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      await runMigrations();
      await ensureConfiguredAdmin();
    })().catch((error) => {
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
