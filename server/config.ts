import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'], quiet: true });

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

const cookieSecure = process.env.COOKIE_SECURE
  ? process.env.COOKIE_SECURE === 'true'
  : isProduction;

export const config = {
  port: Number(process.env.PORT || 3000),
  isProduction,
  authSecret,
  cookieSecure,
  adminEmail: (process.env.ADMIN_EMAIL?.trim() || (isProduction ? '' : 'admin@local.test')).toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProduction ? '' : 'ChangeMe123!'),
};
