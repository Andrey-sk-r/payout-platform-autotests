# Detailed Stage regression failures — 8 September 2026

## Scope and result

- Environment: Stage / preprod2
- Execution: all product `api` and `chromium` projects from `playwright.session.config.js`, one worker, current saved session, mutation flags enabled.
- Discovered product tests: 190.
- Final status: **failed** — 59 individual failure artefacts.
- This report intentionally excludes tokens, OTP values, traces, video and screenshots. The local HTML report remains in `playwright-report-session/`.

## Failure index

| # | Test | Source | Primary error |
|---:|---|---|---|
| 1 | api\auth\auth.api.spec.js >> Payout Platform auth API >> refresh token returns a new token pair and invalidates the old refresh token | `tests\api\auth\auth.api.spec.js:4:3` | Error: refresh JWT token |
| 2 | api\batches\batch-file-upload.api.spec.js >> Payout Platform batch file upload API >> BATCH-UPLOAD-001: CSV upload records row-level validation failures in draft batch | `tests\api\batches\batch-file-upload.api.spec.js:63:3` | Error: create csv upload batch |
| 3 | api\batches\batch-file-upload.api.spec.js >> Payout Platform batch file upload API >> BATCH-UPLOAD-002: SimplePay XLSX upload creates valid draft lines | `tests\api\batches\batch-file-upload.api.spec.js:90:3` | Error: create simplepay-xlsx upload batch |
| 4 | api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-001: create, return for edit, update, resubmit, and approve batch | `tests\api\batches\batch-full-flow.api.spec.js:76:3` | Error: beneficiary destination list |
| 5 | api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-002: marked line guards block invalid cancel and approval states | `tests\api\batches\batch-full-flow.api.spec.js:179:3` | Error: beneficiary destination list |
| 6 | api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-003: compare submitted batch with historical batch returns stable contract shape | `tests\api\batches\batch-full-flow.api.spec.js:251:3` | Error: beneficiary destination list |
| 7 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 cancelled: list and detail expose final-state batch lines | `tests\api\batches\batch-history-states.api.spec.js:30:5` | Error: batch list |
| 8 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_failed: list and detail expose final-state batch lines | `tests\api\batches\batch-history-states.api.spec.js:30:5` | Error: batch list |
| 9 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_partial_failure: list and detail expose final-state batch lines | `tests\api\batches\batch-history-states.api.spec.js:30:5` | Error: batch list |
| 10 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_success: list and detail expose final-state batch lines | `tests\api\batches\batch-history-states.api.spec.js:30:5` | Error: batch list |
| 11 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 approved: status filter is accepted even when no rows exist | `tests\api\batches\batch-history-states.api.spec.js:56:5` | Error: batch list |
| 12 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 insufficient_balance: status filter is accepted even when no rows exist | `tests\api\batches\batch-history-states.api.spec.js:56:5` | Error: batch list |
| 13 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 processing: status filter is accepted even when no rows exist | `tests\api\batches\batch-history-states.api.spec.js:56:5` | Error: batch list |
| 14 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-003 processing: detail exposes in-flight line statuses when rows exist | `tests\api\batches\batch-history-states.api.spec.js:70:3` | Error: batch list |
| 15 | api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-004 continue execution is guarded outside insufficient balance state | `tests\api\batches\batch-history-states.api.spec.js:83:3` | Error: batch list |
| 16 | api\batches\batch-payroll-import.api.spec.js >> Payout Platform batch payroll import API >> BATCH-PAYROLL-001: active SimplePay credential can list payroll runs | `tests\api\batches\batch-payroll-import.api.spec.js:84:3` | Error: provider credential list |
| 17 | api\batches\batch-payroll-import.api.spec.js >> Payout Platform batch payroll import API >> BATCH-PAYROLL-004: SimplePay pay run loads into a draft batch asynchronously | `tests\api\batches\batch-payroll-import.api.spec.js:118:3` | Error: provider credential list |
| 18 | api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-DETAIL-001: get-by-uuid include_items returns batch detail and line array | `tests\api\batches\batch-read-contract.api.spec.js:30:3` | Error: batch list |
| 19 | api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 draft: get-list status filter returns matching statuses | `tests\api\batches\batch-read-contract.api.spec.js:17:5` | Error: batch list |
| 20 | api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 returned_for_edit: get-list status filter returns matching statuses | `tests\api\batches\batch-read-contract.api.spec.js:17:5` | Error: batch list |
| 21 | api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 submitted: get-list status filter returns matching statuses | `tests\api\batches\batch-read-contract.api.spec.js:17:5` | Error: batch list |
| 22 | api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-001: draft mark-deleted endpoint accepts draft batch | `tests\api\batches\batch-state-transitions.api.spec.js:84:3` | Error: create Draft Delete batch |
| 23 | api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-002: submitted batch can be cancelled | `tests\api\batches\batch-state-transitions.api.spec.js:99:3` | Error: beneficiary destination list |
| 24 | api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-003: scheduled approved batch can be moved back to submitted and cancelled | `tests\api\batches\batch-state-transitions.api.spec.js:118:3` | Error: beneficiary destination list |
| 25 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-CREATE-002: create accepts beneficiary without destinations | `tests\api\beneficiaries\beneficiaries.api.spec.js:162:3` | Error: create beneficiary without destinations |
| 26 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-LIST-001: destination-list returns destination rows with beneficiary and rail data | `tests\api\beneficiaries\beneficiaries.api.spec.js:89:3` | Error: beneficiary destination list |
| 27 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-LIST-002: destination-list supports approved EFT filter | `tests\api\beneficiaries\beneficiaries.api.spec.js:101:3` | Error: beneficiary destination list |
| 28 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-STATUS-NEG-002: destination-change-status rejects unsupported status | `tests\api\beneficiaries\beneficiaries.api.spec.js:237:3` | Error: beneficiary destination list |
| 29 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DETAIL-001: get-details returns beneficiary, documents, and creator metadata | `tests\api\beneficiaries\beneficiaries.api.spec.js:119:3` | Error: beneficiary list |
| 30 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DOC-UPLOAD-NEG-001: document-upload rejects missing file | `tests\api\beneficiaries\beneficiaries.api.spec.js:261:3` | Error: beneficiary list |
| 31 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-LIST-001: beneficiary-list returns paginated beneficiary rows | `tests\api\beneficiaries\beneficiaries.api.spec.js:65:3` | Error: beneficiary list |
| 32 | api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-LIST-002: beneficiary-list filters by display name substring | `tests\api\beneficiaries\beneficiaries.api.spec.js:77:3` | Error: beneficiary list |
| 33 | api\beneficiaries\beneficiary-destination-lifecycle.api.spec.js >> Payout Platform beneficiary destination positive lifecycle API >> BEN-DEST-LIFE-001: create, update, approve, add, reject, and delete disposable e-wallet destinations | `tests\api\beneficiaries\beneficiary-destination-lifecycle.api.spec.js:43:3` | Error: create disposable beneficiary |
| 34 | api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-AUTH-NEG-MAIN: GET /v1/payout-platform/dashboard/get rejects unauthenticated request | `tests\api\dashboard\dashboard.api.spec.js:16:5` | Error: apiRequestContext.get: socket hang up |
| 35 | api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-GET-001: dashboard/get returns dashboard object for overview widgets | `tests\api\dashboard\dashboard.api.spec.js:23:3` | Error: dashboard get |
| 36 | api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-GET-002: dashboard/get-employee-customer returns employee dashboard object | `tests\api\dashboard\dashboard.api.spec.js:33:3` | Error: employee customer dashboard get |
| 37 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-ACTIVE-NEG-003: update-active rejects invalid boolean type for existing credential | `tests\api\provider-credentials\provider-credentials.api.spec.js:260:3` | Error: provider credential list |
| 38 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-APIKEY-NEG-003: update-apikey rejects empty API key for existing credential | `tests\api\provider-credentials\provider-credentials.api.spec.js:296:3` | Error: provider credential list |
| 39 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-CRUD-001: create, get, update, update-active, update-apikey, and delete disposable provider credential | `tests\api\provider-credentials\provider-credentials.api.spec.js:339:3` | Error: create provider credential |
| 40 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-GET-001: get-by-uuid returns a provider credential from the list | `tests\api\provider-credentials\provider-credentials.api.spec.js:139:3` | Error: provider credential list |
| 41 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-001: get-list returns provider credentials without exposing API keys | `tests\api\provider-credentials\provider-credentials.api.spec.js:62:3` | Error: provider credential list |
| 42 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-002: get-list filters by provider_code, name, client_id, and is_active | `tests\api\provider-credentials\provider-credentials.api.spec.js:76:3` | Error: create filterable provider credential |
| 43 | api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-003: get-list accepts limit zero and returns list shape | `tests\api\provider-credentials\provider-credentials.api.spec.js:119:3` | Error: provider credential list |
| 44 | api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-001: provider-job/list returns list shape and provider job item contract when rows exist | `tests\api\provider-jobs\provider-jobs.api.spec.js:46:3` | Error: provider job list |
| 45 | api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-002: provider-job/list supports limit and offset pagination boundaries | `tests\api\provider-jobs\provider-jobs.api.spec.js:60:3` | Error: provider job list |
| 46 | api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-003: provider-job/list accepts limit zero and returns list shape despite swagger minimum | `tests\api\provider-jobs\provider-jobs.api.spec.js:84:3` | Error: provider job list |
| 47 | api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-004: provider-job/list filters by live provider_code, status, and operation_type when jobs exist | `tests\api\provider-jobs\provider-jobs.api.spec.js:68:3` | Error: provider job list |
| 48 | api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-STATUS-001: provider-job/get-status returns status for a live job when jobs exist | `tests\api\provider-jobs\provider-jobs.api.spec.js:109:3` | Error: provider job list |
| 49 | api\settings\settings.api.spec.js >> Payout Platform settings API >> returns current user profile | `tests\api\settings\settings.api.spec.js:4:3` | Error: settings me |
| 50 | api\settings\settings.api.spec.js >> Payout Platform settings API >> returns organisation info without exposing provider API keys | `tests\api\settings\settings.api.spec.js:12:3` | Error: organisation info |
| 51 | api\settings\team.api.spec.js >> Payout Platform settings team API >> TEAM-LIST-001: get-list returns team members with roles and statuses | `tests\api\settings\team.api.spec.js:65:3` | Error: org user list |
| 52 | api\settings\team.api.spec.js >> Payout Platform settings team API >> TEAM-MUT-001: invite, update, resend invite, disable, enable, and disable disposable user | `tests\api\settings\team.api.spec.js:144:3` | Error: invite disposable org user |
| 53 | ui\batch-state-pages.ui.spec.js >> Batch state pages >> shows draft batch entry actions and empty-batch guard | `tests\ui\batch-state-pages.ui.spec.js:276:3` | Error: POST /v1/payout-platform/batch/approve |
| 54 | ui\beneficiaries.ui.spec.js >> Beneficiaries UI actions >> BEN-UI-001: create eWallet beneficiary from New Beneficiary modal | `tests\ui\beneficiaries.ui.spec.js:380:3` | Error: expect(locator).toBeVisible() failed |
| 55 | ui\history-beneficiary-search.ui.spec.js >> History beneficiary search with date range >> filters created history batches by beneficiary and their actual updated date | `tests\ui\history-beneficiary-search.ui.spec.js:236:3` | Error: expect(received).toHaveLength(expected) |
| 56 | ui\invoice-batch-compatibility.ui.spec.js >> Invoice and draft-batch compatibility >> INV-BATCH-002: parsing invoice remains batch-selectable by requirement | `tests\ui\invoice-batch-compatibility.ui.spec.js:200:3` | Test timeout of 420000ms exceeded. |
| 57 | ui\invoice-parser-formats.ui.spec.js >> Invoice parser format contracts >> INV-PARSER-001: valid ZAR documents retain a non-zero amount for every supported format | `tests\ui\invoice-parser-formats.ui.spec.js:104:3` | Test timeout of 420000ms exceeded. |
| 58 | ui\settings-integrations.ui.spec.js >> Settings Integrations >> INT-UI-001: integrations page opens from route | `tests\ui\settings-integrations.ui.spec.js:170:3` | Error: create disposable integration |
| 59 | ui\settings-team.ui.spec.js >> Settings Team UI >> TEAM-UI-001: team page renders list and invite modal validation | `tests\ui\settings-team.ui.spec.js:197:3` | Error: expect(locator).toBeVisible() failed |

## Detailed evidence

### 1. api\auth\auth.api.spec.js >> Payout Platform auth API >> refresh token returns a new token pair and invalidates the old refresh token

- Test source: `tests\api\auth\auth.api.spec.js:4:3`
- Playwright artefact: `test-results\api-auth-auth.api-Payout-P-ff518-dates-the-old-refresh-token-api\error-context.md`
- Status: **FAILED**

```text
Error: refresh JWT token

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/auth/refresh-token
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  content-type: application/json
  content-length: 417
← 400 Bad Request
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 363
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:22:14 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/auth/refresh-token","trace_id":"01a07fae-723f-709e-bda9-ba71756f87f3","request_time":"835.156µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. ","code":"auth","sub_code":"","trace_id":"01a07fae-723f-709e-bda9-ba71756f87f3","field":""}}
```

### 2. api\batches\batch-file-upload.api.spec.js >> Payout Platform batch file upload API >> BATCH-UPLOAD-001: CSV upload records row-level validation failures in draft batch

- Test source: `tests\api\batches\batch-file-upload.api.spec.js:63:3`
- Playwright artefact: `test-results\api-batches-batch-file-upl-15fc2-ion-failures-in-draft-batch-api\error-context.md`
- Status: **FAILED**

```text
Error: create csv upload batch

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 101
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 421
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:22:19 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/create","trace_id":"01a07fae-86cd-74ca-9c87-fbc1b38ef44b","request_time":"310.307µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fae-86cd-74ca-9c87-fbc1b38ef44b","field":""}}
```

### 3. api\batches\batch-file-upload.api.spec.js >> Payout Platform batch file upload API >> BATCH-UPLOAD-002: SimplePay XLSX upload creates valid draft lines

- Test source: `tests\api\batches\batch-file-upload.api.spec.js:90:3`
- Playwright artefact: `test-results\api-batches-batch-file-upl-771de-d-creates-valid-draft-lines-api\error-context.md`
- Status: **FAILED**

```text
Error: create simplepay-xlsx upload batch

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 123
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 421
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:22:34 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/create","trace_id":"01a07fae-c048-7a14-a828-9efdf5e0d31e","request_time":"336.542µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fae-c048-7a14-a828-9efdf5e0d31e","field":""}}
```

### 4. api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-001: create, return for edit, update, resubmit, and approve batch

- Test source: `tests\api\batches\batch-full-flow.api.spec.js:76:3`
- Playwright artefact: `test-results\api-batches-batch-full-flo-5dbb4--resubmit-and-approve-batch-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&disabled=false&per_page=20
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:22:40 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fae-d843-7139-ba4c-051a94e1e3dc","request_time":"291.169µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fae-d843-7139-ba4c-051a94e1e3dc","field":""}}
```

### 5. api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-002: marked line guards block invalid cancel and approval states

- Test source: `tests\api\batches\batch-full-flow.api.spec.js:179:3`
- Playwright artefact: `test-results\api-batches-batch-full-flo-01977--cancel-and-approval-states-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&disabled=false&per_page=20
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:22:58 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07faf-210a-7cb8-9484-bd66418b2d0c","request_time":"315.828µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07faf-210a-7cb8-9484-bd66418b2d0c","field":""}}
```

### 6. api\batches\batch-full-flow.api.spec.js >> Payout Platform batch API full flow >> BATCH-FLOW-003: compare submitted batch with historical batch returns stable contract shape

- Test source: `tests\api\batches\batch-full-flow.api.spec.js:251:3`
- Playwright artefact: `test-results\api-batches-batch-full-flo-1809a-turns-stable-contract-shape-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&disabled=false&per_page=20
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:23:14 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07faf-5e59-72e6-90c0-e221fe728c42","request_time":"312.154µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07faf-5e59-72e6-90c0-e221fe728c42","field":""}}
```

### 7. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 cancelled: list and detail expose final-state batch lines

- Test source: `tests\api\batches\batch-history-states.api.spec.js:30:5`
- Playwright artefact: `test-results\api-batches-batch-history--c89a9-ose-final-state-batch-lines-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=cancelled&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:24:58 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb0-f60b-7191-99a5-653adac8227d","request_time":"263.338µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb0-f60b-7191-99a5-653adac8227d","field":""}}
```

### 8. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_failed: list and detail expose final-state batch lines

- Test source: `tests\api\batches\batch-history-states.api.spec.js:30:5`
- Playwright artefact: `test-results\api-batches-batch-history--c1a8c-ose-final-state-batch-lines-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=completed_failed&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:24:07 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb0-2d5d-7b3c-ad51-6c43f94d61d3","request_time":"299.141µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb0-2d5d-7b3c-ad51-6c43f94d61d3","field":""}}
```

### 9. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_partial_failure: list and detail expose final-state batch lines

- Test source: `tests\api\batches\batch-history-states.api.spec.js:30:5`
- Playwright artefact: `test-results\api-batches-batch-history--d7351-ose-final-state-batch-lines-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=completed_partial_failure&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:23:50 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07faf-e983-7c56-9104-457632e57ce6","request_time":"303.866µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07faf-e983-7c56-9104-457632e57ce6","field":""}}
```

### 10. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-001 completed_success: list and detail expose final-state batch lines

- Test source: `tests\api\batches\batch-history-states.api.spec.js:30:5`
- Playwright artefact: `test-results\api-batches-batch-history--a58c7-ose-final-state-batch-lines-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=completed_success&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:23:34 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07faf-ac00-7af9-9055-7f537e0375f1","request_time":"332.177µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07faf-ac00-7af9-9055-7f537e0375f1","field":""}}
```

### 11. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 approved: status filter is accepted even when no rows exist

- Test source: `tests\api\batches\batch-history-states.api.spec.js:56:5`
- Playwright artefact: `test-results\api-batches-batch-history--16f62-ted-even-when-no-rows-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=approved&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:25:13 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb1-2fbc-7330-9cde-ff872f6feef4","request_time":"367.469µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb1-2fbc-7330-9cde-ff872f6feef4","field":""}}
```

### 12. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 insufficient_balance: status filter is accepted even when no rows exist

- Test source: `tests\api\batches\batch-history-states.api.spec.js:56:5`
- Playwright artefact: `test-results\api-batches-batch-history--46278-ted-even-when-no-rows-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=insufficient_balance&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:09 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-0923-7062-8fed-29ae3ca4093f","request_time":"329.331µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-0923-7062-8fed-29ae3ca4093f","field":""}}
```

### 13. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-002 processing: status filter is accepted even when no rows exist

- Test source: `tests\api\batches\batch-history-states.api.spec.js:56:5`
- Playwright artefact: `test-results\api-batches-batch-history--33a17-ted-even-when-no-rows-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=processing&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:25:17 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb1-3e80-732c-b86d-fc29b8d5dc06","request_time":"2.788134ms"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb1-3e80-732c-b86d-fc29b8d5dc06","field":""}}
```

### 14. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-003 processing: detail exposes in-flight line statuses when rows exist

- Test source: `tests\api\batches\batch-history-states.api.spec.js:70:3`
- Playwright artefact: `test-results\api-batches-batch-history--6546f-ne-statuses-when-rows-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=processing&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:13 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-19f8-72a6-b813-35155626d596","request_time":"317.176µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-19f8-72a6-b813-35155626d596","field":""}}
```

### 15. api\batches\batch-history-states.api.spec.js >> Payout Platform batch history result states >> BATCH-HISTORY-004 continue execution is guarded outside insufficient balance state

- Test source: `tests\api\batches\batch-history-states.api.spec.js:83:3`
- Playwright artefact: `test-results\api-batches-batch-history--bf159--insufficient-balance-state-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=completed_failed&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:27 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-5168-77c4-bfe7-5fdfbad647f0","request_time":"316.624µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-5168-77c4-bfe7-5fdfbad647f0","field":""}}
```

### 16. api\batches\batch-payroll-import.api.spec.js >> Payout Platform batch payroll import API >> BATCH-PAYROLL-001: active SimplePay credential can list payroll runs

- Test source: `tests\api\batches\batch-payroll-import.api.spec.js:84:3`
- Playwright artefact: `test-results\api-batches-batch-payroll--88148-ntial-can-list-payroll-runs-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list?provider_code=simplepay&is_active=true&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:42 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb2-8b74-7887-b35c-71cdd8b248fe","request_time":"321.435µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-8b74-7887-b35c-71cdd8b248fe","field":""}}
```

### 17. api\batches\batch-payroll-import.api.spec.js >> Payout Platform batch payroll import API >> BATCH-PAYROLL-004: SimplePay pay run loads into a draft batch asynchronously

- Test source: `tests\api\batches\batch-payroll-import.api.spec.js:118:3`
- Playwright artefact: `test-results\api-batches-batch-payroll--896ed--draft-batch-asynchronously-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list?provider_code=simplepay&is_active=true&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:48 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb2-a0c4-79bc-a081-5eef2427b8b3","request_time":"476.377µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-a0c4-79bc-a081-5eef2427b8b3","field":""}}
```

### 18. api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-DETAIL-001: get-by-uuid include_items returns batch detail and line array

- Test source: `tests\api\batches\batch-read-contract.api.spec.js:30:3`
- Playwright artefact: `test-results\api-batches-batch-read-con-41344-batch-detail-and-line-array-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=submitted&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 422
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:21 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb3-24d9-727f-8c90-bc88c6e50ab4","request_time":"992.16µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-24d9-727f-8c90-bc88c6e50ab4","field":""}}
```

### 19. api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 draft: get-list status filter returns matching statuses

- Test source: `tests\api\batches\batch-read-contract.api.spec.js:17:5`
- Playwright artefact: `test-results\api-batches-batch-read-con-3ebc1-r-returns-matching-statuses-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=draft&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:26:52 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-b1a1-7587-8f46-e2214e1a9af2","request_time":"345.544µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-b1a1-7587-8f46-e2214e1a9af2","field":""}}
```

### 20. api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 returned_for_edit: get-list status filter returns matching statuses

- Test source: `tests\api\batches\batch-read-contract.api.spec.js:17:5`
- Playwright artefact: `test-results\api-batches-batch-read-con-e072a-r-returns-matching-statuses-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=returned_for_edit&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:09 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-f3c8-78bd-aff8-a13692082ee3","request_time":"293.843µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-f3c8-78bd-aff8-a13692082ee3","field":""}}
```

### 21. api\batches\batch-read-contract.api.spec.js >> Payout Platform batch API read contracts >> BATCH-LIST-001 submitted: get-list status filter returns matching statuses

- Test source: `tests\api\batches\batch-read-contract.api.spec.js:17:5`
- Playwright artefact: `test-results\api-batches-batch-read-con-aa32f-r-returns-matching-statuses-api\error-context.md`
- Status: **FAILED**

```text
Error: batch list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/get-list?status=submitted&limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 423
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:05 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/get-list","trace_id":"01a07fb2-e665-7a6d-981f-ec1f8e945fdf","request_time":"255.248µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb2-e665-7a6d-981f-ec1f8e945fdf","field":""}}
```

### 22. api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-001: draft mark-deleted endpoint accepts draft batch

- Test source: `tests\api\batches\batch-state-transitions.api.spec.js:84:3`
- Playwright artefact: `test-results\api-batches-batch-state-tr-44102-ndpoint-accepts-draft-batch-api\error-context.md`
- Status: **FAILED**

```text
Error: create Draft Delete batch

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 113
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 421
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:26 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/create","trace_id":"01a07fb3-37dd-77bb-90cc-339e6601d0fc","request_time":"295.964µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-37dd-77bb-90cc-339e6601d0fc","field":""}}
```

### 23. api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-002: submitted batch can be cancelled

- Test source: `tests\api\batches\batch-state-transitions.api.spec.js:99:3`
- Playwright artefact: `test-results\api-batches-batch-state-tr-a00ad-tted-batch-can-be-cancelled-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&disabled=false&per_page=20
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:38 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fb3-66a2-73bc-a1dc-7db1742a1294","request_time":"399.704µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-66a2-73bc-a1dc-7db1742a1294","field":""}}
```

### 24. api\batches\batch-state-transitions.api.spec.js >> Payout Platform batch API state transitions >> BATCH-STATE-003: scheduled approved batch can be moved back to submitted and cancelled

- Test source: `tests\api\batches\batch-state-transitions.api.spec.js:118:3`
- Playwright artefact: `test-results\api-batches-batch-state-tr-03747--to-submitted-and-cancelled-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&disabled=false&per_page=20
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:27:53 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fb3-9e78-7850-9a85-3fc4548431f1","request_time":"281.683µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-9e78-7850-9a85-3fc4548431f1","field":""}}
```

### 25. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-CREATE-002: create accepts beneficiary without destinations

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:162:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-cbb23-iciary-without-destinations-api\error-context.md`
- Status: **FAILED**

```text
Error: create beneficiary without destinations

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 114
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 427
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:29:30 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/create","trace_id":"01a07fb5-19fb-736f-9b8f-b98114f9c9ce","request_time":"429.441µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb5-19fb-736f-9b8f-b98114f9c9ce","field":""}}
```

### 26. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-LIST-001: destination-list returns destination rows with beneficiary and rail data

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:89:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-1e22b-h-beneficiary-and-rail-data-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?limit=10&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:28:16 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fb3-faa8-7a99-92b7-49d2dd652019","request_time":"313.554µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-faa8-7a99-92b7-49d2dd652019","field":""}}
```

### 27. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-LIST-002: destination-list supports approved EFT filter

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:101:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-0a9bd-upports-approved-EFT-filter-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?status=approved&rail=eft&disabled=false&limit=10&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:28:32 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fb4-385c-7a2d-b23d-df825ab4abf2","request_time":"307.307µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb4-385c-7a2d-b23d-df825ab4abf2","field":""}}
```

### 28. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DEST-STATUS-NEG-002: destination-change-status rejects unsupported status

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:237:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-d1f56--rejects-unsupported-status-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary destination list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/destination-list?limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:29:48 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/destination-list","trace_id":"01a07fb5-6049-7018-86cf-7c119b735419","request_time":"293.743µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb5-6049-7018-86cf-7c119b735419","field":""}}
```

### 29. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DETAIL-001: get-details returns beneficiary, documents, and creator metadata

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:119:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-10fae-uments-and-creator-metadata-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/beneficiary-list?limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:28:47 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/beneficiary-list","trace_id":"01a07fb4-7185-704e-8f83-ad948ed2bb5f","request_time":"285.783µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb4-7185-704e-8f83-ad948ed2bb5f","field":""}}
```

### 30. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-DOC-UPLOAD-NEG-001: document-upload rejects missing file

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:261:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-8ca41-upload-rejects-missing-file-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/beneficiary-list?limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:30:06 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/beneficiary-list","trace_id":"01a07fb5-a846-7014-90f6-367740f54370","request_time":"301.316µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb5-a846-7014-90f6-367740f54370","field":""}}
```

### 31. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-LIST-001: beneficiary-list returns paginated beneficiary rows

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:65:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-3f9ce--paginated-beneficiary-rows-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/beneficiary-list?limit=10&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:28:06 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/beneficiary-list","trace_id":"01a07fb3-d2e1-7e9c-890b-4579952c2561","request_time":"279.218µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-d2e1-7e9c-890b-4579952c2561","field":""}}
```

### 32. api\beneficiaries\beneficiaries.api.spec.js >> Payout Platform beneficiary API >> BEN-LIST-002: beneficiary-list filters by display name substring

- Test source: `tests\api\beneficiaries\beneficiaries.api.spec.js:77:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-8e4fa-s-by-display-name-substring-api\error-context.md`
- Status: **FAILED**

```text
Error: beneficiary list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/beneficiary-list?limit=20&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:28:12 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/beneficiary-list","trace_id":"01a07fb3-eb99-7dcb-81c3-5dd4a3f2d771","request_time":"355.427µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb3-eb99-7dcb-81c3-5dd4a3f2d771","field":""}}
```

### 33. api\beneficiaries\beneficiary-destination-lifecycle.api.spec.js >> Payout Platform beneficiary destination positive lifecycle API >> BEN-DEST-LIFE-001: create, update, approve, add, reject, and delete disposable e-wallet destinations

- Test source: `tests\api\beneficiaries\beneficiary-destination-lifecycle.api.spec.js:43:3`
- Playwright artefact: `test-results\api-beneficiaries-benefici-aa3c5-sable-e-wallet-destinations-api\error-context.md`
- Status: **FAILED**

```text
Error: create disposable beneficiary

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/beneficiary/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 133
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 427
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:30:22 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/beneficiary/create","trace_id":"01a07fb5-e68f-7d35-8d6e-1e474ce03de7","request_time":"283.717µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb5-e68f-7d35-8d6e-1e474ce03de7","field":""}}
```

### 34. api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-AUTH-NEG-MAIN: GET /v1/payout-platform/dashboard/get rejects unauthenticated request

- Test source: `tests\api\dashboard\dashboard.api.spec.js:16:5`
- Playwright artefact: `test-results\api-dashboard-dashboard.ap-ee36f-cts-unauthenticated-request-api\error-context.md`
- Status: **FAILED**

```text
Error: apiRequestContext.get: socket hang up
Call log:
  - → GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/dashboard/get
    - user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
    - accept: application/json
    - accept-encoding: gzip,deflate,br
```

### 35. api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-GET-001: dashboard/get returns dashboard object for overview widgets

- Test source: `tests\api\dashboard\dashboard.api.spec.js:23:3`
- Playwright artefact: `test-results\api-dashboard-dashboard.ap-33779-object-for-overview-widgets-api\error-context.md`
- Status: **FAILED**

```text
Error: dashboard get

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/dashboard/get
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 422
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:30:56 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/dashboard/get","trace_id":"01a07fb6-6aa3-7d16-94db-8008e6e6a31d","request_time":"279.747µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb6-6aa3-7d16-94db-8008e6e6a31d","field":""}}
```

### 36. api\dashboard\dashboard.api.spec.js >> Payout Platform dashboard API >> DASH-GET-002: dashboard/get-employee-customer returns employee dashboard object

- Test source: `tests\api\dashboard\dashboard.api.spec.js:33:3`
- Playwright artefact: `test-results\api-dashboard-dashboard.ap-95d6b-s-employee-dashboard-object-api\error-context.md`
- Status: **FAILED**

```text
Error: employee customer dashboard get

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/dashboard/get-employee-customer
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 439
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:31:18 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/dashboard/get-employee-customer","trace_id":"01a07fb6-c0cd-7d15-a2ba-53ce3c11bc5d","request_time":"901.62µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb6-c0cd-7d15-a2ba-53ce3c11bc5d","field":""}}
```

### 37. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-ACTIVE-NEG-003: update-active rejects invalid boolean type for existing credential

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:260:3`
- Playwright artefact: `test-results\api-provider-credentials-p-efa20-ype-for-existing-credential-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 436
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:33:10 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb8-77fd-7de5-8736-2dba4559a727","request_time":"297.25µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb8-77fd-7de5-8736-2dba4559a727","field":""}}
```

### 38. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-APIKEY-NEG-003: update-apikey rejects empty API key for existing credential

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:296:3`
- Playwright artefact: `test-results\api-provider-credentials-p-0077f-key-for-existing-credential-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:33:27 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb8-b814-75b9-b593-ba1e1a2ceeb5","request_time":"298.842µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb8-b814-75b9-b593-ba1e1a2ceeb5","field":""}}
```

### 39. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-CRUD-001: create, get, update, update-active, update-apikey, and delete disposable provider credential

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:339:3`
- Playwright artefact: `test-results\api-provider-credentials-p-f30b2-posable-provider-credential-api\error-context.md`
- Status: **FAILED**

```text
Error: create provider credential

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 161
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 435
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:33:44 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/create","trace_id":"01a07fb8-fcd3-798b-9827-d2cf6e0c2288","request_time":"361.451µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb8-fcd3-798b-9827-d2cf6e0c2288","field":""}}
```

### 40. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-GET-001: get-by-uuid returns a provider credential from the list

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:139:3`
- Playwright artefact: `test-results\api-provider-credentials-p-1e729-er-credential-from-the-list-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:32:43 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb8-0e9c-7084-b701-3538f59e65b4","request_time":"283.925µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb8-0e9c-7084-b701-3538f59e65b4","field":""}}
```

### 41. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-001: get-list returns provider credentials without exposing API keys

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:62:3`
- Playwright artefact: `test-results\api-provider-credentials-p-c9250-s-without-exposing-API-keys-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 437
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:31:37 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb7-09cb-7d55-b487-8056d7e9fdec","request_time":"275.227µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb7-09cb-7d55-b487-8056d7e9fdec","field":""}}
```

### 42. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-002: get-list filters by provider_code, name, client_id, and is_active

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:76:3`
- Playwright artefact: `test-results\api-provider-credentials-p-9381b-ame-client-id-and-is-active-api\error-context.md`
- Status: **FAILED**

```text
Error: create filterable provider credential

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/create
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 192
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 435
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:31:51 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/create","trace_id":"01a07fb7-4159-705c-987d-a43cdf90aac5","request_time":"817.645µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb7-4159-705c-987d-a43cdf90aac5","field":""}}
```

### 43. api\provider-credentials\provider-credentials.api.spec.js >> Payout Platform provider credential API >> PC-LIST-003: get-list accepts limit zero and returns list shape

- Test source: `tests\api\provider-credentials\provider-credentials.api.spec.js:119:3`
- Playwright artefact: `test-results\api-provider-credentials-p-4cd2c-zero-and-returns-list-shape-api\error-context.md`
- Status: **FAILED**

```text
Error: provider credential list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/get-list?limit=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 435
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:31:54 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/get-list","trace_id":"01a07fb7-4f1e-70de-ab04-7dcd0b4fd97d","request_time":"411.4µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb7-4f1e-70de-ab04-7dcd0b4fd97d","field":""}}
```

### 44. api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-001: provider-job/list returns list shape and provider job item contract when rows exist

- Test source: `tests\api\provider-jobs\provider-jobs.api.spec.js:46:3`
- Playwright artefact: `test-results\api-provider-jobs-provider-6dac6-em-contract-when-rows-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: provider job list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-job/list?limit=10&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:34:00 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-job/list","trace_id":"01a07fb9-3b54-7927-9c31-2cdfe28e1c26","request_time":"303.316µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb9-3b54-7927-9c31-2cdfe28e1c26","field":""}}
```

### 45. api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-002: provider-job/list supports limit and offset pagination boundaries

- Test source: `tests\api\provider-jobs\provider-jobs.api.spec.js:60:3`
- Playwright artefact: `test-results\api-provider-jobs-provider-761ce-ffset-pagination-boundaries-api\error-context.md`
- Status: **FAILED**

```text
Error: provider job list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-job/list?limit=1&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:34:15 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-job/list","trace_id":"01a07fb9-7569-7535-97c5-f1004846c274","request_time":"525.144µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fb9-7569-7535-97c5-f1004846c274","field":""}}
```

### 46. api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-003: provider-job/list accepts limit zero and returns list shape despite swagger minimum

- Test source: `tests\api\provider-jobs\provider-jobs.api.spec.js:84:3`
- Playwright artefact: `test-results\api-provider-jobs-provider-97f37-ape-despite-swagger-minimum-api\error-context.md`
- Status: **FAILED**

```text
Error: provider job list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-job/list?limit=0&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:34:59 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-job/list","trace_id":"01a07fba-21b6-7d3b-bf39-17a524c53c15","request_time":"293.682µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-21b6-7d3b-bf39-17a524c53c15","field":""}}
```

### 47. api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-LIST-004: provider-job/list filters by live provider_code, status, and operation_type when jobs exist

- Test source: `tests\api\provider-jobs\provider-jobs.api.spec.js:68:3`
- Playwright artefact: `test-results\api-provider-jobs-provider-1caba-ration-type-when-jobs-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: provider job list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-job/list?limit=10&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:34:56 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-job/list","trace_id":"01a07fba-12ce-74b8-96bf-daa83c90790d","request_time":"464.498µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-12ce-74b8-96bf-daa83c90790d","field":""}}
```

### 48. api\provider-jobs\provider-jobs.api.spec.js >> Payout Platform provider job API >> JOB-STATUS-001: provider-job/get-status returns status for a live job when jobs exist

- Test source: `tests\api\provider-jobs\provider-jobs.api.spec.js:109:3`
- Playwright artefact: `test-results\api-provider-jobs-provider-112e5--a-live-job-when-jobs-exist-api\error-context.md`
- Status: **FAILED**

```text
Error: provider job list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-job/list?limit=1&offset=0
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:35:16 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-job/list","trace_id":"01a07fba-60e8-71c0-8cde-f054fcd8a654","request_time":"486.431µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-60e8-71c0-8cde-f054fcd8a654","field":""}}
```

### 49. api\settings\settings.api.spec.js >> Payout Platform settings API >> returns current user profile

- Test source: `tests\api\settings\settings.api.spec.js:4:3`
- Playwright artefact: `test-results\api-settings-settings.api--44376-eturns-current-user-profile-api\error-context.md`
- Status: **FAILED**

```text
Error: settings me

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/settings/me
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 420
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:35:32 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/settings/me","trace_id":"01a07fba-a1d9-7219-b774-1f3c4f59b717","request_time":"283.803µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-a1d9-7219-b774-1f3c4f59b717","field":""}}
```

### 50. api\settings\settings.api.spec.js >> Payout Platform settings API >> returns organisation info without exposing provider API keys

- Test source: `tests\api\settings\settings.api.spec.js:12:3`
- Playwright artefact: `test-results\api-settings-settings.api--83cdd--exposing-provider-API-keys-api\error-context.md`
- Status: **FAILED**

```text
Error: organisation info

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/settings/get-organisation-info
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 439
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:35:47 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/settings/get-organisation-info","trace_id":"01a07fba-db54-71c4-8acc-ab927589caed","request_time":"329.814µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-db54-71c4-8acc-ab927589caed","field":""}}
```

### 51. api\settings\team.api.spec.js >> Payout Platform settings team API >> TEAM-LIST-001: get-list returns team members with roles and statuses

- Test source: `tests\api\settings\team.api.spec.js:65:3`
- Playwright artefact: `test-results\api-settings-team.api-Payo-f7ff3-ers-with-roles-and-statuses-api\error-context.md`
- Status: **FAILED**

```text
Error: org user list

expect(response).toBeOK() failed


Call log:
→ GET https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/org-user/get-list
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 426
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:35:54 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/org-user/get-list","trace_id":"01a07fba-f753-750b-936d-785ed22bafc8","request_time":"291.932µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fba-f753-750b-936d-785ed22bafc8","field":""}}
```

### 52. api\settings\team.api.spec.js >> Payout Platform settings team API >> TEAM-MUT-001: invite, update, resend invite, disable, enable, and disable disposable user

- Test source: `tests\api\settings\team.api.spec.js:144:3`
- Playwright artefact: `test-results\api-settings-team.api-Payo-70519-and-disable-disposable-user-api\error-context.md`
- Status: **FAILED**

```text
Error: invite disposable org user

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/org-user/invite
  user-agent: Playwright/1.59.1 (x64; windows 10.0) node/24.14
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 138
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 424
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:36:21 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/org-user/invite","trace_id":"01a07fbb-5f09-7f16-ba49-63a175be3225","request_time":"409.031µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fbb-5f09-7f16-ba49-63a175be3225","field":""}}
```

### 53. ui\batch-state-pages.ui.spec.js >> Batch state pages >> shows draft batch entry actions and empty-batch guard

- Test source: `tests\ui\batch-state-pages.ui.spec.js:276:3`
- Playwright artefact: `test-results\ui-batch-state-pages.ui-Ba-6567b-tions-and-empty-batch-guard-chromium\error-context.md`
- Status: **FAILED**

```text
Error: POST /v1/payout-platform/batch/approve

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/batch/approve
  user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.7727.15 Safari/537.36
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 118
← 400 Bad Request
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 402
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:02:31 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/batch/approve","trace_id":"01a07f9c-6817-76a4-a5ec-08b08c1abda2","request_time":"16.80531ms"},"error":{"title":"OTP Invalid code","detail":"Invalid email OTP code. \n=========================\n DetailOnlyTest: otp_invalid: OTP Invalid code. Invalid email OTP code. ","code":"otp_invalid","sub_code":"","trace_id":"01a07f9c-6817-76a4-a5ec-08b08c1abda2","field":""}}
```

### 54. ui\beneficiaries.ui.spec.js >> Beneficiaries UI actions >> BEN-UI-001: create eWallet beneficiary from New Beneficiary modal

- Test source: `tests\ui\beneficiaries.ui.spec.js:380:3`
- Playwright artefact: `test-results\ui-beneficiaries.ui-Benefi-a1b7a--from-New-Beneficiary-modal-chromium\error-context.md`
- Status: **FAILED**

```text
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Beneficiaries' }).first()
Expected: visible
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 30000ms
  - waiting for getByRole('heading', { name: 'Beneficiaries' }).first()
```

### 55. ui\history-beneficiary-search.ui.spec.js >> History beneficiary search with date range >> filters created history batches by beneficiary and their actual updated date

- Test source: `tests\ui\history-beneficiary-search.ui.spec.js:236:3`
- Playwright artefact: `test-results\ui-history-beneficiary-sea-96d96-d-their-actual-updated-date-chromium\error-context.md`
- Status: **FAILED**

```text
Error: expect(received).toHaveLength(expected)

Expected length: 2
Received length: 1
Received array:  ["No history batches found
Try changing the search query or filters."]
```

### 56. ui\invoice-batch-compatibility.ui.spec.js >> Invoice and draft-batch compatibility >> INV-BATCH-002: parsing invoice remains batch-selectable by requirement

- Test source: `tests\ui\invoice-batch-compatibility.ui.spec.js:200:3`
- Playwright artefact: `test-results\ui-invoice-batch-compatibi-47db0-h-selectable-by-requirement-chromium\error-context.md`
- Status: **FAILED**

```text
Test timeout of 420000ms exceeded.
```

### 57. ui\invoice-parser-formats.ui.spec.js >> Invoice parser format contracts >> INV-PARSER-001: valid ZAR documents retain a non-zero amount for every supported format

- Test source: `tests\ui\invoice-parser-formats.ui.spec.js:104:3`
- Playwright artefact: `test-results\ui-invoice-parser-formats.-ea268--for-every-supported-format-chromium\error-context.md`
- Status: **FAILED**

```text
Test timeout of 420000ms exceeded.
```

### 58. ui\settings-integrations.ui.spec.js >> Settings Integrations >> INT-UI-001: integrations page opens from route

- Test source: `tests\ui\settings-integrations.ui.spec.js:170:3`
- Playwright artefact: `test-results\ui-settings-integrations.u-e9297-tions-page-opens-from-route-chromium\error-context.md`
- Status: **FAILED**

```text
Error: create disposable integration

expect(response).toBeOK() failed


Call log:
→ POST https://api-lightweight.olympus.preprod2.solcard.co.za/v1/payout-platform/provider-credential/create
  user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.7727.15 Safari/537.36
  accept: application/json
  accept-encoding: gzip,deflate,br
  Authorization: [redacted]
  content-type: application/json
  content-length: 161
← 401 Unauthorized
  access-control-allow-headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Client-Type, X-Client-Version, X-Access-Token, X-App-Type, X-Trace-Id
  access-control-allow-origin: *
  cache-control: no-cache, no-store, must-revalidate
  content-length: 435
  content-type: application/json; charset=utf-8
  date: Tue, 08 Sep 2026 06:21:07 GMT

Response text:
{"meta":{"route":"/v1/payout-platform/provider-credential/create","trace_id":"01a07fad-6f5c-76cb-84bd-5d22159463f4","request_time":"321.033µs"},"error":{"title":"","detail":"Invalid or expired token. \n=========================\n DetailOnlyTest: auth: Invalid or expired token. Error verify token: token has invalid claims: token is expired. ","code":"auth","sub_code":"","trace_id":"01a07fad-6f5c-76cb-84bd-5d22159463f4","field":""}}
```

### 59. ui\settings-team.ui.spec.js >> Settings Team UI >> TEAM-UI-001: team page renders list and invite modal validation

- Test source: `tests\ui\settings-team.ui.spec.js:197:3`
- Playwright artefact: `test-results\ui-settings-team.ui-Settin-24128-and-invite-modal-validation-chromium\error-context.md`
- Status: **FAILED**

```text
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Team Members' })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 10000ms
  - waiting for getByRole('heading', { name: 'Team Members' })
```

