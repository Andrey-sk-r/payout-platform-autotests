# WAIT FOR MERGE: SO-5125

API test for [SO-5125](https://netwell.atlassian.net/browse/SO-5125): the PaySpace credential
(`provider_code=payspace`, client_id + client_secret) behind the organisation flag
`payout_config.features_config.pay_space`. Written by the QA agent on 17.12.2026 (gaps run to the
12.12 report). Outside `tests/`, so a regular run does not pick it up. Do not move it there or push it
without review.

## What it checks (SOLnova test; there PaySpace is not mocked and no staging key exists)

1. `restore-config` before; `hermes-service/organisation/get-config` → `pay_space.enabled=false`.
2. Flag off: `provider-credential/create` payspace and `payspace/company-list` → 400
   `operation_not_allowed` / `organisation_service_disabled`; get-by-uuid, update, delete of an unknown
   uuid → `not_found` (and get-by-uuid of `SO5125_FOREIGN_CREDENTIAL_UUID`, a key of another org, if set).
3. Override with `pay_space.enabled=true`, waits for `pay_space` in `settings/me.enabled_features`.
4. Invented pair: 3 sequential + 3 parallel creates → each `provider_credential` / `rejected`, the secret
   never echoed; api_key does not replace the secret (`should_not_be_empty client_secret`) nor bypass
   the token check; whitespace secret; `provider_code` PaySpace / " payspace " / xero / unknown →
   `invalid_value`; name, client_id, client_secret of 256 → `invalid_value`.
5. `company-list` with not-a-uuid, SQL-like text, 300 chars, upper-case and random uuid → `not_found`,
   no 5xx/SQL/stack; empty → `invalid_value provider_credential_uuid`; a foreign key → `not_found`.
6. An own SimplePay key (inactive, invented api_key — SimplePay create does not call the provider) →
   `company-list` → `invalid_value` «Provider credential must belong to PaySpace»; the key is deleted in
   `finally`. The PaySpace list does not contain the invented client_id.
7. `restore-config` in `afterEach`, read-back `pay_space.enabled=false`.

Not covered (needs a PaySpace mock on test or a staging key): saving a key, duplicate client_id,
changing the secret, `changed_concurrently`, company-list verdicts (ZAR), turning the flag off for an org
that already has a key.

Side effects: for ~1 min the organisation has PaySpace on; an inactive SimplePay key exists for a few
seconds and is soft-deleted.

## Run

Variables in `session-run/.env.dev`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`,
`ORG_API_BASE_URL`, `SOLMATE_ORGANISATION_UUID`, `HERMES_SERVICE_SECRET`. Optional:
`SO5125_ORGANISATION_UUID` (another test org), `SO5125_USER_EMAIL` / `SO5125_USER_PASSWORD` (a Payout Admin
of that org), `SO5125_FOREIGN_CREDENTIAL_UUID` (a key of another org, used read-only).

    RUN_SO5125_PAYSPACE_GATE=true npx playwright test --config wait-for-merge/SO-5125/playwright.config.js

## Runs

- 17.12.2026 03:26 МСК — 1 passed (14 s) against «3rd test org» with its own Payout Admin (SOLmate override
  belonged to another test group that night); restore checked, pay_space back to false.
