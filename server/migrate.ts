import './config.js';

const { closeDatabase, initializeDatabase } = await import('./db');

try {
  await initializeDatabase();
  console.log('Database migrations and configured admin are ready.');
} finally {
  await closeDatabase();
}
