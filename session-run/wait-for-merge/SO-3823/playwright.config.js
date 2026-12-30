const { defineConfig } = require('@playwright/test');
const path = require('node:path');
const dotenv = require('dotenv');

const envName = process.env.PLATFORM_ENV || 'dev';
dotenv.config({ path: path.resolve(__dirname, '../..', `.env.${envName}`) });

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.api\.spec\.js/,
  timeout: 15 * 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLATFORM_API_BASE_URL,
    extraHTTPHeaders: { Accept: 'application/json' },
  },
});
