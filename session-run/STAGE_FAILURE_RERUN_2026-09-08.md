# Headed rerun of prior Stage failures — 8 September 2026

## Scope and result

- Environment: Stage / preprod2
- Execution: 187 test instances from the 21 spec files containing all 59 tests that failed in the original full regression; `api` and headed `chromium` projects, one worker, mutation flags enabled.
- Authentication: fresh Stage session established with the automatically calculated daily OTP (`0000MMDD`) before the rerun.
- Final status: **failed** — 5 individual failure artefacts.
- This report intentionally excludes tokens, OTP values, traces, video and screenshots. The local HTML report remains in `playwright-report-session/`.

## Failure index

| # | Test | Source | Primary error |
|---:|---|---|---|
| 1 | ui\batch-state-pages.ui.spec.js >> Batch state pages >> shows cancelled and scheduled batches in History | `tests\ui\batch-state-pages.ui.spec.js:304:3` | Error: expect(locator).toBeVisible() failed |
| 2 | ui\history-beneficiary-search.ui.spec.js >> History beneficiary search with date range >> filters created history batches by beneficiary and their actual updated date | `tests\ui\history-beneficiary-search.ui.spec.js:236:3` | Error: expect(received).toHaveLength(expected) |
| 3 | ui\invoice-batch-compatibility.ui.spec.js >> Invoice and draft-batch compatibility >> INV-BATCH-001: non-zero ZAR invoice becomes eligible and can target a draft | `tests\ui\invoice-batch-compatibility.ui.spec.js:174:3` | Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at https://payout.preprod.olympusmobile.co.za/dashboard |
| 4 | ui\invoice-parser-formats.ui.spec.js >> Invoice parser format contracts >> INV-PARSER-001: valid ZAR documents retain a non-zero amount for every supported format | `tests\ui\invoice-parser-formats.ui.spec.js:104:3` | Error: expect(locator).toContainText(expected) failed |
| 5 | ui\settings-integrations.ui.spec.js >> Settings Integrations >> INT-UI-002: table and default pagination are rendered | `tests\ui\settings-integrations.ui.spec.js:176:3` | Error: expect(locator).toHaveText(expected) failed |

## Detailed evidence

### 1. ui\batch-state-pages.ui.spec.js >> Batch state pages >> shows cancelled and scheduled batches in History

- Test source: `tests\ui\batch-state-pages.ui.spec.js:304:3`
- Playwright artefact: `test-results\ui-batch-state-pages.ui-Ba-ffda4-cheduled-batches-in-History-chromium\error-context.md`
- Status: **FAILED**
- Classification: **UI contract mismatch**
- What happened: The searched cancelled row was present and showed the expected status and amount. Its action cell was empty; no button named Open existed, although the row itself was interactive.
- Recommended next action: Confirm whether a cancelled History row should open by clicking the row. If yes, update the test to exercise that interaction; if an explicit Open button is required, log a UI defect.

```text
Error: expect(locator).toBeVisible() failed

Locator: getByRole('row').filter({ hasText: 'Codex UI Test Cancelled State 20260908072516' }).first().getByRole('button', { name: 'Open' })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 10000ms
  - waiting for getByRole('row').filter({ hasText: 'Codex UI Test Cancelled State 20260908072516' }).first().getByRole('button', { name: 'Open' })
```

### 2. ui\history-beneficiary-search.ui.spec.js >> History beneficiary search with date range >> filters created history batches by beneficiary and their actual updated date

- Test source: `tests\ui\history-beneficiary-search.ui.spec.js:236:3`
- Playwright artefact: `test-results\ui-history-beneficiary-sea-96d96-d-their-actual-updated-date-chromium\error-context.md`
- Status: **FAILED**
- Classification: **Eventual-consistency / synchronisation issue**
- What happened: The UI sent batch/get-list with the created beneficiary, both process-date boundaries set to 2026-09-08, and cancelled included in status. The API returned HTTP 200 with list: []. A later same-date assertion in this serial file passed.
- Recommended next action: Poll the History list until the two freshly cancelled batches are indexed, with a bounded timeout; investigate backend indexing only if the later retry remains empty.

```text
Error: expect(received).toHaveLength(expected)

Expected length: 2
Received length: 1
Received array:  ["No history batches found
Try changing the search query or filters."]
```

### 3. ui\invoice-batch-compatibility.ui.spec.js >> Invoice and draft-batch compatibility >> INV-BATCH-001: non-zero ZAR invoice becomes eligible and can target a draft

- Test source: `tests\ui\invoice-batch-compatibility.ui.spec.js:174:3`
- Playwright artefact: `test-results\ui-invoice-batch-compatibi-0650a-ible-and-can-target-a-draft-chromium\error-context.md`
- Status: **FAILED**
- Classification: **Transient Stage connectivity failure**
- What happened: The browser timed out navigating to /dashboard before login, invoice upload, selection, or draft-batch creation began.
- Recommended next action: Rerun this scenario after the Stage endpoint is reachable. This result does not establish an invoice or batch-product failure.

```text
Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at https://payout.preprod.olympusmobile.co.za/dashboard
Call log:
  - navigating to "https://payout.preprod.olympusmobile.co.za/dashboard", waiting until "load"
```

### 4. ui\invoice-parser-formats.ui.spec.js >> Invoice parser format contracts >> INV-PARSER-001: valid ZAR documents retain a non-zero amount for every supported format

- Test source: `tests\ui\invoice-parser-formats.ui.spec.js:104:3`
- Playwright artefact: `test-results\ui-invoice-parser-formats.-ea268--for-every-supported-format-chromium\error-context.md`
- Status: **FAILED**
- Classification: **Formatting contract mismatch**
- What happened: The uploaded invoice reached new status and displayed a non-zero amount, 70.88. The only failed condition was the visual requirement that the row contain the ZAR symbol R.
- Recommended next action: Decide whether the inbox must render a ZAR symbol. If not, assert non-zero numeric amount plus currency data; if yes, log a UI currency-formatting defect.

```text
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('row', { name: /INV-PARSER-VALID-1788852547934-0-0\.pdf/ })
Expected pattern: /R\s*[1-9]/
Received string:  "BRIGHT TRADE - ORANGE DIVISIONINV-TEST-1789 · INV-PARSER-VALID-1788852547934-0-0.pdf70.88due 18 Sept 2026new—08 Sept 2026vuma thulisile"
Timeout: 10000ms

Call log:
  - Expect "toContainText" with timeout 10000ms
  - waiting for getByRole('row', { name: /INV-PARSER-VALID-1788852547934-0-0\.pdf/ })
    13 × locator resolved to <tr role="row" data-rac="" tabindex="-1" data-level="1" class="table__row" data-slot="table-row" aria-selected="false" data-selection-mode="multiple" data-react-aria-pressable="true" id="react-aria8609009397-_r_kg_" data-collection="react-aria8609009397-_r_q_" data-key="01a07feb-c7df-7d37-acef-3182fe06e8c2" aria-labelledby="react-aria8609009397-_r_p_-01a07feb-c7df-7d37-acef-3182fe06e8c2-react-aria-2">…</tr>
       - unexpected value "BRIGHT TRADE - ORANGE DIVISIONINV-TEST-1789 · INV-PARSER-VALID-1788852547934-0-0.pdf70.88due 18 Sept 2026new—08 Sept 2026vuma thulisile"
```

### 5. ui\settings-integrations.ui.spec.js >> Settings Integrations >> INT-UI-002: table and default pagination are rendered

- Test source: `tests\ui\settings-integrations.ui.spec.js:176:3`
- Playwright artefact: `test-results\ui-settings-integrations.u-12007-ult-pagination-are-rendered-chromium\error-context.md`
- Status: **FAILED**
- Classification: **Brittle test assertion**
- What happened: The list request used limit=50 and offset=0 and the expected table headers rendered. The pagination button now has accessible text "50 per page", not exactly "50".
- Recommended next action: Change the assertion to contain "50" or assert the request parameters; this is not a pagination-product failure.

```text
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('button', { name: 'Per page' })
Expected: "50"
Received: "50 per page"
Timeout:  10000ms

Call log:
  - Expect "toHaveText" with timeout 10000ms
  - waiting for getByRole('button', { name: 'Per page' })
    13 × locator resolved to <button data-rac="" tabindex="0" type="button" aria-label="Per page" aria-expanded="false" aria-haspopup="listbox" data-slot="select-trigger" id="react-aria2290163226-_r_1e_" data-react-aria-pressable="true" class="select__trigger pagination-sizer__trigger" aria-labelledby="react-aria2290163226-_r_1j_ react-aria2290163226-_r_1e_">…</button>
       - unexpected value "50 per page"
```

