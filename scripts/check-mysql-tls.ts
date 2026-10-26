import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { rootCertificates } from 'node:tls';
import mysql from 'mysql2/promise';
import { mysqlOptions, pool } from '../server/mysql.js';

try {
  await pool.query('SELECT 1');
  const cipher = await pool.query<{ Value: string }>("SHOW STATUS LIKE 'Ssl_cipher'");
  assert.ok(cipher.rows[0]?.Value, 'TLS encryption must be active');
  await assert.rejects(
    () => mysql.createConnection({
      ...mysqlOptions,
      host: 'mismatch.invalid',
      stream: () => connect({ host: mysqlOptions.host!, port: mysqlOptions.port! }),
    }),
    (error: unknown) => {
      const tlsError = error as { code?: string; message?: string };
      return tlsError.code === 'ERR_TLS_CERT_ALTNAME_INVALID'
        || (tlsError.code === 'HANDSHAKE_SSL_ERROR' && /Hostname\/IP does not match/.test(tlsError.message || ''));
    },
    'Wrong server identity must be rejected',
  );
  await assert.rejects(
    () => mysql.createConnection({
      ...mysqlOptions,
      ssl: { ca: [...rootCertificates], rejectUnauthorized: true, verifyIdentity: true },
    }),
    (error: unknown) => {
      const tlsError = error as { code: string; message?: string };
      return ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(tlsError.code)
        || (tlsError.code === 'HANDSHAKE_SSL_ERROR' && /self.signed certificate|unable to verify|unable to get.*issuer certificate/i.test(tlsError.message || ''));
    },
    'Untrusted server certificate must be rejected',
  );
  console.log('TLS verified: valid CA/IP accepted; mismatched hostname and untrusted CA rejected.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'TLS verification failed');
  const actual = (error as { actual?: { code?: string; message?: string } }).actual;
  if (actual) console.error({ code: actual.code, message: actual.message });
  process.exitCode = 1;
} finally { await pool.end(); }
