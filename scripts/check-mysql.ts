import { pool } from '../server/mysql.js';
try {
  console.log((await pool.query('SELECT VERSION() AS version')).rows);
  console.log((await pool.query("SHOW STATUS LIKE 'Ssl_cipher'")).rows);
  console.log((await pool.query('SHOW TABLES')).rows);
} catch (error) {
  const cert = (error as { cert?: { subjectaltname?: string; subject?: unknown } }).cert;
  if (cert) console.error({ subject: cert.subject, subjectaltname: cert.subjectaltname });
  console.error(error instanceof Error ? error.message : 'Connection failed');
  process.exitCode = 1;
} finally { await pool.end(); }
