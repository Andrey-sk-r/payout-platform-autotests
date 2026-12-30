# WAIT FOR MERGE: SO-3968

These are opt-in browser QA checks, outside the default test discovery folder. Do not add them to a regular run or push them without review.

Open **Payout STAGE** in a dedicated Playwright CLI browser, sign in manually, and navigate to the Approvals review page for a disposable QA batch. Do not reuse a regular user browser or production. Run each file with the approved Playwright CLI session, for example:

    playwright-cli -s=<dedicated-session> run-code --filename wait-for-merge/SO-3968/force-approve-layout.cjs
    playwright-cli -s=<dedicated-session> run-code --filename wait-for-merge/SO-3968/normal-approve-layout.cjs

Only the exact STAGE OTP and approval requests are fulfilled locally. Other non-read requests from the page are blocked during each check. Test codes are synthetic and the batch is never approved. Each run reloads the review page and removes its interception. No app credentials, tenant IDs, or batch IDs are stored here.


Before a run replace `<PLATFORM_API_BASE_URL>` in the script with the value from `.env.stage`; do not commit it.
