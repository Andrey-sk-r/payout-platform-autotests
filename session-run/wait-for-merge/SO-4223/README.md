# WAIT FOR MERGE: SO-4223

API test for [SO-4223](https://netwell.atlassian.net/browse/SO-4223): a payout rail switched off in
`[payout_config.service_config]` of the organisation is refused before money moves. Written by the QA
agent on 15.12.2026 and **not run yet**: the SOLmate config override needs QA's consent first.

Outside `tests/`, so a regular run does not pick it up. Do not move it there or push it without review.

## What it does (SOLnova test only, `service_access_enforced=true` there)

1. `restore-config` of SOLmate before the test. Payout API: login, `switch-organisation` to SOLmate,
   batch A with one one-time EFT line R10, submit (validated while EFT is on); a beneficiary without destinations.
2. Override of the SOLmate config: `payout_config.service_config` with all seven payout keys,
   only `eft_withdraw.enabled=false` (a key missing from a declared section counts as off).
   Waits for the effective config (`hermes-service/organisation/get-config`).
3. `settings/me`: `available_rails` = rtc, payshap, e-wallet, solmate_card, employee_card.
4. Batch B: EFT draft line → `validation_errors` `{field: rail, code: service_disabled}`; RTC draft line valid.
5. `beneficiary/create-destination` on EFT → 400 `operation_not_allowed` / `organisation_service_disabled`.
6. Approve of batch A with `force_approve=true` → `approve_status=error`, the EFT line in `validation_errors`.
7. `restore-config` in `finally` and in `afterEach`, read-back of the effective `eft_withdraw`.

Side effects: while the override lives (~1-2 min), all EFT payouts of SOLmate on test are refused.
Batch A stays Submitted with R10, batch B stays Draft; nothing is executed if the gate works.

## Run

Variables in `session-run/.env.dev`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`,
`PLATFORM_APPROVAL_PHONE_OTP`, `ORG_API_BASE_URL`, `ORG_API_LOGIN`, `ORG_API_PASSWORD`,
`SOLMATE_ORGANISATION_UUID`, `HERMES_SERVICE_SECRET`, `ALLOW_MUTATING_BATCH_TESTS=true`.

    npx playwright test --config wait-for-merge/SO-4223/playwright.config.js
