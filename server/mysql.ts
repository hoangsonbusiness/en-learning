import './config.js';
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { attachDatabasePool } from '@vercel/functions';
import type { PoolConnection, PoolOptions, ResultSetHeader } from 'mysql2/promise';

const uri = process.env.MYSQL_URL?.trim();
if (process.env.NODE_ENV === 'test' && process.env.MYSQL_INTEGRATION_TEST === 'true'
    && (!process.env.TEST_MYSQL_URL || !process.env.TEST_MYSQL_CA_CERT)) {
  throw new Error('Integration tests require dedicated TEST_MYSQL_URL and TEST_MYSQL_CA_CERT.');
}
const url = uri ? new URL(uri) : undefined;
if (url && url.protocol !== 'mysql:') throw new Error('MYSQL_URL must use mysql://.');
const host = url?.hostname || process.env.MYSQL_HOST;
const database = url ? decodeURIComponent(url.pathname.slice(1)) : process.env.MYSQL_DATABASE;
if (!host || !database) throw new Error('Configure MYSQL_URL or MYSQL_HOST and MYSQL_DATABASE.');
const ca = process.env.MYSQL_CA_CERT?.replace(/\\n/g, '\n').trim()
  || (process.env.MYSQL_CA_CERT_PATH ? readFileSync(process.env.MYSQL_CA_CERT_PATH, 'utf8') : undefined);
if (!ca) throw new Error('MYSQL_CA_CERT or MYSQL_CA_CERT_PATH is required.');

// Parse credentials explicitly: URI query parameters cannot override strict TLS settings.
export const mysqlOptions: PoolOptions = {
  host,
  port: Number(url?.port || process.env.MYSQL_PORT || 3306),
  user: url ? decodeURIComponent(url.username) : process.env.MYSQL_USER,
  password: url ? decodeURIComponent(url.password) : process.env.MYSQL_PASSWORD,
  database,
  ssl: { ca, rejectUnauthorized: true, verifyIdentity: true },
  connectionLimit: process.env.VERCEL ? 3 : 8,
  maxIdle: 1,
  idleTimeout: 10_000,
  connectTimeout: 10_000,
  enableKeepAlive: true,
  supportBigNumbers: true,
  bigNumberStrings: true,
  dateStrings: true,
  timezone: 'Z',
  charset: 'utf8mb4',
};
export const mysqlPool = mysql.createPool(mysqlOptions);
// Vercel detects the callback pool's config; PromisePool does not expose it.
if (process.env.VERCEL) attachDatabasePool(mysqlPool.pool);

export async function query<T = Record<string, unknown>>(
  executor: Pick<PoolConnection, 'query'>,
  sql: string,
  values: unknown[] = [],
): Promise<{ rows: T[]; rowCount: number }> {
  const [result] = await executor.query(sql, values);
  return Array.isArray(result)
    ? { rows: result as T[], rowCount: result.length }
    : { rows: [], rowCount: (result as ResultSetHeader).affectedRows };
}

export const pool = {
  query: <T = Record<string, unknown>>(sql: string, values: unknown[] = []) =>
    query<T>(mysqlPool, sql, values),
  async connect() {
    const connection = await mysqlPool.getConnection();
    return {
      query: <T = Record<string, unknown>>(sql: string, values: unknown[] = []) =>
        query<T>(connection, sql, values),
      release: () => connection.release(),
    };
  },
  end: () => mysqlPool.end(),
};
export type DatabasePool = typeof pool;
