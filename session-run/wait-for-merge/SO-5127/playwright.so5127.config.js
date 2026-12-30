const path = require('node:path');
const dotenv = require('dotenv');
const { defineConfig } = require('@playwright/test');

dotenv.config({ path: path.resolve(__dirname, '..', '..', `.env.${process.env.PLATFORM_ENV || 'dev'}`) });

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.(api|ui)\.spec\.js/,
  timeout: 300_000,
  workers: 1,
  reporter: [['list']],
});
