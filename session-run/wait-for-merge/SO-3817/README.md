# WAIT FOR MERGE: SO-3817

API test for [SO-3817](https://netwell.atlassian.net/browse/SO-3817): which batches a change of a destination affects.
Written by the QA agent on 24.12.2026 from the epic branch (`feature-SO-2705-beneficiary-centric-flow`, `b335343a8`).
The same behaviour was checked by hand on the epic stand; the script was not run there because it needs its own login.
Do not move it to `tests/` before the merge.

`FindAffectedBatchesByDestinationUuid` has no endpoint: the test reads it through `delete-destination-preview` and
`delete-destination`. Submitted, returned and draft batches of one destination are in `SO-3774` (`SO3774-001`).

## What it checks

1. `SO3817-001`: deleted, cancelled and unrelated batches are left out, two lines in a batch give one batch, an unused
   destination gives an empty answer.
2. `SO3817-002`: 35 batches on one destination are all returned. The task asks for a limit and the code has none:
   review this test if a limit is added.
3. `SO3817-003`: a batch of 80 lines on 40 destinations, each line shows the state of its own destination.
4. `SO3817-004`: an unknown destination is `not_found`; also one of another organisation when
   `FOREIGN_DESTINATION_UUID` is set.

Not covered: approved, processing and insufficient_balance batches (`SO3774-005` covers approved), the number of database
queries, the notification mails.

Side effects: `SO3817-001` leaves one cancelled batch and one beneficiary without destinations (SO-5523 keeps it from the
archive). Nothing is approved or paid.

## Run

Variables in `session-run/.env.<PLATFORM_ENV>`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`;
optional `SOLMATE_ORGANISATION_UUID`, `FOREIGN_DESTINATION_UUID`.

    RUN_SO3817_AFFECTED_BATCHES=true ALLOW_MUTATING_BATCH_TESTS=true npx playwright test --config wait-for-merge/SO-3817/playwright.config.js

## Runs

- 24.12.2026, dev — 4 skipped: the stand answers route_not_found on delete-destination-preview (checked before login).
