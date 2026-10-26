import { runMigrations, closeDatabase } from '../server/db.js';
try {
  await runMigrations();
  console.log('MySQL schema ready. No admin or sample data created.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Schema initialization failed');
  process.exitCode = 1;
} finally { await closeDatabase(); }
