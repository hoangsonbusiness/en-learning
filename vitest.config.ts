import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', ...(process.env.MYSQL_INTEGRATION_TEST === 'true' ? [] : ['server/app.integration.test.ts'])],
    env: {
      NODE_ENV: 'test',
      ...(process.env.MYSQL_INTEGRATION_TEST === 'true' ? {
        MYSQL_URL: process.env.TEST_MYSQL_URL || '',
        MYSQL_CA_CERT: process.env.TEST_MYSQL_CA_CERT || '',
        MYSQL_CA_CERT_PATH: '',
      } : {}),
    },
    environment: 'node',
    fileParallelism: false,
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
