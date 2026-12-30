const path = require('node:path');
const dotenv = require('dotenv');
const { defineConfig } = require('@playwright/test');

dotenv.config({ path: path.resolve(__dirname, '..', '..', `.env.${process.env.PLATFORM_ENV || 'dev'}`) });

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.api\.spec\.js/,
  // The negative public-error scenarios require an isolated rejected SimplePay credential.
  // Exclude them from the regular regression until that fixture is available.
  testIgnore: process.env.RUN_SO4629_PUBLIC_ERRORS === 'true' ? [] : ['**/so4629-payroll-import-public-errors.api.spec.js'],
  timeout: 300_000,
  workers: 1,
  reporter: [['list']],
});
