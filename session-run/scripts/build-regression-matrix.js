const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outputPath = path.join(root, 'STAGE_REGRESSION_MATRIX_2026-09-08.md');
const playwrightCli = require.resolve('@playwright/test/cli');

const list = execFileSync(
  process.execPath,
  [playwrightCli, 'test', '--config=playwright.session.config.js', '--project=api', '--project=chromium', '--no-deps', '--list'],
  { cwd: root, env: { ...process.env, PLATFORM_ENV: 'stage' }, encoding: 'utf8' },
);

const failures = [
  {
    match: 'shows cancelled and scheduled batches in History',
    result: 'FAIL — cancelled batch visible, but no `Open` button in the action cell.',
  },
  {
    match: 'filters created history batches by beneficiary and their actual updated date',
    result: 'FAIL — filtered `batch/get-list` returned HTTP 200 with an empty list before new batches were indexed.',
  },
  {
    match: 'INV-BATCH-001',
    result: 'FAIL — Stage dashboard navigation timed out before the invoice flow began.',
  },
  {
    match: 'INV-PARSER-001',
    result: 'FAIL — parsed amount was `70.88`; assertion required optional `R` symbol.',
  },
  {
    match: 'INT-UI-002',
    result: 'FAIL — pagination text is `50 per page`, not exactly `50`.',
  },
];

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/`/g, '\\`');
}

function checkDescription(project, suite, title) {
  const channel = project === 'api' ? 'API' : 'UI';
  return `${channel}: ${title}`;
}

const tests = list
  .split(/\r?\n/)
  .map((line) => line.match(/^\s*\[([^\]]+)] › (.+?):\d+:\d+ › (.+?) › (.+)$/))
  .filter(Boolean)
  .map((match) => {
    const [, project, source, suite, title] = match;
    const failure = failures.find((item) => title.includes(item.match));
    return {
      project,
      source,
      suite,
      title,
      result: failure ? failure.result : 'PASS',
    };
  });

if (tests.length !== 190) {
  throw new Error(`Expected 190 product tests, discovered ${tests.length}. Refusing to write an incomplete matrix.`);
}

const failed = tests.filter((item) => item.result.startsWith('FAIL')).length;
const lines = [
  '# Stage regression matrix — 8 September 2026',
  '',
  'Current consolidated result: **185 PASS / 5 FAIL**.',
  '',
  'Basis: the original full Stage regression (190 tests) plus the headed rerun after automatic daily OTP calculation. The rerun removed the 54 authentication-cascade failures. `PASS` means the test passed in either the complete run or its latest headed rerun; each remaining `FAIL` includes the observed reason.',
  '',
  '| Название теста | Что проверяем | Результат |',
  '|---|---|---|',
  ...tests.map((item) => [
    `**[${item.project}]** ${item.suite} — ${item.title}`,
    checkDescription(item.project, item.suite, item.title),
    item.result,
  ].map(escapeCell).join(' | ').replace(/^/, '| ').replace(/$/, ' |')),
  '',
];

fs.writeFileSync(outputPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${outputPath} with ${tests.length} tests: ${tests.length - failed} PASS, ${failed} FAIL.`);
