const { defineConfig } = require('@playwright/test');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../..', `.env.${process.env.PLATFORM_ENV || 'dev'}`) });

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.ui\.spec\.js/,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: 0,
  outputDir: path.resolve(__dirname, '../../test-results/SO-3780'),
  reporter: [['list']],
});
