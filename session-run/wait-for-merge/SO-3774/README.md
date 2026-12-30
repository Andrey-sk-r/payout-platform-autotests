# WAIT FOR MERGE: SO-3774

API test for [SO-3774](https://netwell.atlassian.net/browse/SO-3774): deleting a destination used by batches
awaiting approval. Written by the QA agent on 23.12.2026 from the epic branch
(`feature-SO-2705-beneficiary-centric-flow`, `b335343a8`). **The scenarios have not been run yet**: dev has no
such code until PR #2943 is merged. The same behaviour was checked by hand on the epic stand on 23.12.2026; the
script was not run there because it needs its own login. Do not move it to `tests/` before the merge.

## What it checks

1. `SO3774-001`: reason rules; preview equals the deletion; each line of a submitted and a returned batch moves
   onto its own one-time copy with the same snapshot, recipient and totals; one `Destination Deleted` record; a
   draft batch cannot be submitted until the line is repointed; a copy cannot be reused, deleted, approved, or
   used to rename the shared beneficiary, also after it is orphaned.
2. `SO3774-002`: pending details and details edited after submit get no copy, `approve_blocked` is true.
3. `SO3774-003`: three parallel deletions, one wins; deletion against submit never leaves a submitted line on a
   deleted destination, no 5xx.
4. `SO3774-004`: a one-time destination in use, an unknown uuid, no token.
5. `SO3774-005`: a copy passes the approve with the same details; an approved batch refuses the deletion, and
   allows it once the schedule is cancelled. Runs only with `ALLOW_SCHEDULED_APPROVE=true`: the batch is approved
   with a date 30 days ahead and the schedule is cancelled in `finally`.
6. `SO3774-006`: a line on a copy is paid (`completed_success`) with the details, amount and fee frozen at submit;
   paid lines stay in the batch and in the CSV export after their destinations are deleted. Runs only with
   `ALLOW_IMMEDIATE_APPROVE=true`: it pays R1 x 2, so only where the payment provider is a mock.

Not covered: maker / checker roles, another organisation, an organisation without `editable_destination`,
the provider ReceiverID (no API returns it), deletion racing an approve.

Side effects: beneficiaries `qa-SO-3774-…` stay in the catalogue, batches are cancelled. Nothing is paid, except by `SO3774-006`, whose batch stays completed.

## Run

The organisation needs `editable_destination`, the user needs Payout Admin. Variables in
`session-run/.env.<PLATFORM_ENV>`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`;
optional `SOLMATE_ORGANISATION_UUID`; for `SO3774-005` and `SO3774-006` also `PLATFORM_PHONE_OTP`.

    RUN_SO3774_DELETE_DESTINATION=true ALLOW_MUTATING_BATCH_TESTS=true npx playwright test --config wait-for-merge/SO-3774/playwright.config.js

## Runs

- 23.12.2026, dev — 5 skipped: the stand answers route_not_found on delete-destination-preview (checked before login).
- 24.12.2026: `SO3774-006` added after the same payment was checked by hand on the epic stand. Not run yet.
