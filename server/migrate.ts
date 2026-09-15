import 'dotenv/config';

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL?.trim();
if (directDatabaseUrl) process.env.DATABASE_URL = directDatabaseUrl;

const { closeDatabase, initializeDatabase } = await import('./db');

try {
  await initializeDatabase();
  console.log('Database migrations and configured admin are ready.');
} finally {
  await closeDatabase();
}
