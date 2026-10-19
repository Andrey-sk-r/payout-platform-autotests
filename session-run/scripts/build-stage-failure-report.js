const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const resultsDir = path.join(root, 'test-results');
const reportPath = path.resolve(root, process.argv[2] || 'STAGE_REGRESSION_2026-09-08.md');
const rerun = process.argv.includes('--rerun');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

function clean(value) {
  return value
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/(authorization:\s*).*/gi, '$1[redacted]')
    .replace(/(access_token|refresh_token|otp_code)(["'=:\s]+)[^\s,"'}]+/gi, '$1$2[redacted]')
    .replace(/\r/g, '')
    .trim();
}

function oneLine(value) {
  return clean(value).replace(/\s+/g, ' ').slice(0, 420);
}

const failures = walk(resultsDir)
  .filter((file) => path.basename(file) === 'error-context.md')
  .map((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const name = text.match(/- Name:\s*(.+)/)?.[1]?.trim() || path.basename(path.dirname(file));
    const location = text.match(/- Location:\s*(.+)/)?.[1]?.trim() || 'not provided';
    const errorBlock = text.match(/# Error details\s*```\s*([\s\S]*?)```/)?.[1] || 'Error details were not captured.';
    const firstLine = clean(errorBlock).split('\n').find((line) => line.trim()) || 'Error details were not captured.';
    return { name, location, errorBlock: clean(errorBlock), summary: oneLine(firstLine), source: path.relative(root, file) };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const rerunInsights = [
  {
    match: 'shows cancelled and scheduled batches in History',
    classification: 'UI contract mismatch',
    evidence: 'The searched cancelled row was present and showed the expected status and amount. Its action cell was empty; no button named Open existed, although the row itself was interactive.',
    action: 'Confirm whether a cancelled History row should open by clicking the row. If yes, update the test to exercise that interaction; if an explicit Open button is required, log a UI defect.',
  },
  {
    match: 'filters created history batches by beneficiary',
    classification: 'Eventual-consistency / synchronisation issue',
    evidence: 'The UI sent batch/get-list with the created beneficiary, both process-date boundaries set to 2026-09-08, and cancelled included in status. The API returned HTTP 200 with list: []. A later same-date assertion in this serial file passed.',
    action: 'Poll the History list until the two freshly cancelled batches are indexed, with a bounded timeout; investigate backend indexing only if the later retry remains empty.',
  },
  {
    match: 'INV-BATCH-001',
    classification: 'Transient Stage connectivity failure',
    evidence: 'The browser timed out navigating to /dashboard before login, invoice upload, selection, or draft-batch creation began.',
    action: 'Rerun this scenario after the Stage endpoint is reachable. This result does not establish an invoice or batch-product failure.',
  },
  {
    match: 'INV-PARSER-001',
    classification: 'Formatting contract mismatch',
    evidence: 'The uploaded invoice reached new status and displayed a non-zero amount, 70.88. The only failed condition was the visual requirement that the row contain the ZAR symbol R.',
    action: 'Decide whether the inbox must render a ZAR symbol. If not, assert non-zero numeric amount plus currency data; if yes, log a UI currency-formatting defect.',
  },
  {
    match: 'INT-UI-002',
    classification: 'Brittle test assertion',
    evidence: 'The list request used limit=50 and offset=0 and the expected table headers rendered. The pagination button now has accessible text "50 per page", not exactly "50".',
    action: 'Change the assertion to contain "50" or assert the request parameters; this is not a pagination-product failure.',
  },
];

function rerunInsight(name) {
  return rerunInsights.find((item) => name.includes(item.match));
}

const lines = [
  rerun
    ? '# Headed rerun of prior Stage failures — 8 September 2026'
    : '# Detailed Stage regression failures — 8 September 2026',
  '',
  '## Scope and result',
  '',
  '- Environment: Stage / preprod2',
  rerun
    ? '- Execution: 187 test instances from the 21 spec files containing all 59 tests that failed in the original full regression; `api` and headed `chromium` projects, one worker, mutation flags enabled.'
    : '- Execution: all product `api` and `chromium` projects from `playwright.session.config.js`, one worker, current saved session, mutation flags enabled.',
  rerun
    ? '- Authentication: fresh Stage session established with the automatically calculated daily OTP (`0000MMDD`) before the rerun.'
    : '- Discovered product tests: 190.',
  `- Final status: **failed** — ${failures.length} individual failure artefacts.`,
  '- This report intentionally excludes tokens, OTP values, traces, video and screenshots. The local HTML report remains in `playwright-report-session/`.',
  '',
  '## Failure index',
  '',
  '| # | Test | Source | Primary error |',
  '|---:|---|---|---|',
  ...failures.map((item, index) => `| ${index + 1} | ${item.name.replace(/\|/g, '\\|')} | \`${item.location}\` | ${item.summary.replace(/\|/g, '\\|')} |`),
  '',
  '## Detailed evidence',
  '',
];

for (const [index, item] of failures.entries()) {
  lines.push(`### ${index + 1}. ${item.name}`);
  lines.push('');
  lines.push(`- Test source: \`${item.location}\``);
  lines.push(`- Playwright artefact: \`${item.source}\``);
  lines.push('- Status: **FAILED**');
  const insight = rerun ? rerunInsight(item.name) : null;
  if (insight) {
    lines.push(`- Classification: **${insight.classification}**`);
    lines.push(`- What happened: ${insight.evidence}`);
    lines.push(`- Recommended next action: ${insight.action}`);
  }
  lines.push('');
  lines.push('```text');
  lines.push(item.errorBlock.slice(0, 3500));
  lines.push('```');
  lines.push('');
}

fs.writeFileSync(reportPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${reportPath} with ${failures.length} failures.`);
