import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';

function requiredInProduction(name: string, developmentFallback: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (isProduction) throw new Error(`${name} must be configured in production.`);
  return developmentFallback;
}

const authSecret = requiredInProduction(
  'AUTH_SECRET',
  'local-development-secret-change-before-deploying-123456',
);
if (isProduction && authSecret.length < 32) {
  throw new Error('AUTH_SECRET must contain at least 32 characters in production.');
}

const databaseSsl = process.env.DATABASE_SSL === 'true';
const databaseCaCertificate = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n').trim();
if (isProduction && databaseSsl && !databaseCaCertificate) {
  throw new Error('DATABASE_CA_CERT is required when DATABASE_SSL=true in production.');
}

const cookieSecure = process.env.COOKIE_SECURE
  ? process.env.COOKIE_SECURE === 'true'
  : isProduction;

export const config = {
  port: Number(process.env.PORT || 3000),
  isProduction,
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://postgres:local-postgres-password@127.0.0.1:54322/postgres',
  databaseSsl,
  databaseCaCertificate,
  authSecret,
  cookieSecure,
  adminEmail: (process.env.ADMIN_EMAIL?.trim() || (isProduction ? '' : 'admin@local.test')).toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProduction ? '' : 'ChangeMe123!'),
};
