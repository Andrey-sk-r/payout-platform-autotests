# WAIT FOR MERGE: SO-3164

API test for [SO-3164](https://netwell.atlassian.net/browse/SO-3164) (rule from [SO-4512](https://netwell.atlassian.net/browse/SO-4512)):
an ordered EFT line of a Payout batch is executed over Nedbank RTC when its amount is within the
organisation threshold `[eft.auto_rtc].max_amount` (inclusive), and over the file EFT rail above it.
Live run by the QA agent on 14.12.2026 (BATCH-20261214-2645): PASSED.

Outside `tests/`, so a regular run does not pick it up. Do not move it there or push it without review.

## What it does (SOLnova test only)

0. `restore-config` of SOLmate before the test, so it starts from the default (file) config.
1. Payout API: login, `switch-organisation` to SOLmate, a draft batch with two one-time EFT lines
   to FNB: R50 000.00 and R50 000.01, submit.
2. Integration-test API: override of the SOLmate config, only `eft.auto_rtc.max_amount` 5 000 000 → 50 000.
   The test waits until the effective config (`hermes-service/organisation/get-config`) shows 50 000.
3. Approve, wait until both lines have an `operation_uuid` (the rail is chosen then), then
   `restore-config` in `finally` and a read-back of the effective threshold. The override lives ~1-2 minutes.
4. Both lines reach `success` in Payout.
5. Org API `service-operation/get-full-data-by-uuid`: `is_rtc=false` for both,
   `executed_is_rtc=true` for R50 000.00 and `false` for R50 000.01, `status=done_success`.

6. `afterEach`: `restore-config` again (also when the test failed at any step) and a read-back
   that the effective `eft.auto_rtc` equals the file config. Restore follows the
   `organisationConfigRestore` fixture of solnova_autotests: Org API token, three attempts, HTTP 200.

Payout API has no executed rail, so Org API is the only API source for it. The provider
(Nedbank / Payaccsys) is not checked: on test both are mocks.

Side effects: one approved batch of R100 000.01 + fees from the SOLmate tenant account, and while
the override lives, other SOLmate EFT payouts above R50 000 also go over file EFT.

## Run

Variables in `session-run/.env.dev` (or `.env.<PLATFORM_ENV>`):
`PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`, `PLATFORM_APPROVAL_PHONE_OTP`
(`PLATFORM_EMAIL_OTP` see `README.md` of `wait-for-merge`), `ORG_API_BASE_URL`,
`ORG_API_LOGIN`, `ORG_API_PASSWORD`, `SOLMATE_ORGANISATION_UUID`, `HERMES_SERVICE_SECRET`, `ALLOW_MUTATING_BATCH_TESTS=true`.

    npx playwright test --config wait-for-merge/SO-3164/playwright.config.js
