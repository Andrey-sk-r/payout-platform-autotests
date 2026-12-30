const { defineConfig } = require('@playwright/test');
const path = require('node:path');
const dotenv = require('dotenv');

// so2705 = stand of the epic branch (session-run/.env.so2705), dev = after the merge into master.
const envName = process.env.PLATFORM_ENV || 'dev';
dotenv.config({ path: path.resolve(__dirname, '../..', `.env.${envName}`) });

module.exports = defineConfig({
  testDir: __dirname,
  globalSetup: require.resolve('./global-setup.js'),
  testMatch: /.*\.api\.spec\.js/,
  timeout: 3 * 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { extraHTTPHeaders: { Accept: 'application/json' } },
});
