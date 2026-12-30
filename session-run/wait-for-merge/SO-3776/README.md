# WAIT FOR MERGE: SO-3776

API test for [SO-3776](https://netwell.atlassian.net/browse/SO-3776): refresh of a batch line's payment
details from the catalogue, and keep of the current ones. Written by the QA agent on 22.12.2026 from the
code of the epic branch (`feature-SO-2705-beneficiary-centric-flow`, `b335343a8`). **The script's scenarios
have not been run yet**: dev has no such routes until PR #2943 is merged. The same behaviour was checked by hand on
the epic stand on 22.12.2026 and matched; the script was not run there because it needs its own login. Outside `tests/`, so a regular run does not
pick it up. Do not move it there or push it without review.

## What it checks

1. `SO3776-001`: in a submitted batch refresh, keep and bulk are refused. After a return without a choice the
   old details stay and `catalog_diff` shows the new ones. Keep writes one audit record per line of the
   destination and changes nothing on the lines; it is refused when there is nothing to keep or the reason is
   over 500 characters. Refresh of one line takes the other line of the destination too, leaves the other
   destination, amounts, fees, references, statuses and totals. A repeat writes nothing.
2. `SO3776-002`: bulk refresh takes the good destination and skips a deleted one with all its lines and a
   reason; a single refresh from the deleted destination is refused.
3. `SO3776-003`: five parallel calls on one destination — each line written once, one audit record each, no 5xx.
4. `SO3776-004`: unknown line and batch → `not_found`, empty body → 4xx, no token → 401.

Not covered: maker / checker roles and a line of another organisation (one account only), `marked_for_edit`
lines, a changed tariff, an employee card line, refresh racing an approve.

Side effects: beneficiaries `qa-SO-3776-…` stay in the catalogue, batches are cancelled. No approve, nothing is paid.

## Run

The user needs Payout Admin (submits, returns, refreshes). Variables in `session-run/.env.<PLATFORM_ENV>`:
`PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`; optional
`SOLMATE_ORGANISATION_UUID` (switches to it). A stand without the feature is detected before any login and
the tests are skipped.

    RUN_SO3776_SNAPSHOT_REFRESH=true ALLOW_MUTATING_BATCH_TESTS=true npx playwright test --config wait-for-merge/SO-3776/playwright.config.js

## Runs

- 22.12.2026, dev — 4 skipped: the stand answers route_not_found on refresh-snapshot (checked before login).
