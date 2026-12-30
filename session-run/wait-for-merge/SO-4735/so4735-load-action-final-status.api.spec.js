// WAIT FOR MERGE: SO-4735 — two jobs of one payroll load action never leave the action with a status that disagrees
// with its import records. Needs the epic branch of SO-2705 on the stand. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4735 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4735: the action lock and the sweeper live in the SO-2705 epic branch (README.md)');
test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true',
  'Set ALLOW_MUTATING_BATCH_TESTS=true to create draft batches');

const PP = '/v1/payout-platform/';
const FINAL = ['failed', 'completed', 'completed_with_errors'];
const ACTION_FINAL = ['completed', 'completed_with_errors'];
const ROUNDS = Number(process.env.SO4735_ROUNDS || 5);
// Pay runs SimplePay does not have: their import fails with any key.
const MISSING_RUNS = ['999999901', '999999902'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-4735 final status of a payroll load action with two jobs', () => {
  test.describe.configure({ timeout: 900_000 });

  let api;
  let simplePay;
  let payRuns = []; // empty: SimplePay rejects the key or the company has no pay runs

  const result = async (response, label) => {
    expect(response.ok(), label).toBeTruthy();
    return (await response.json()).result;
  };
  const detail = async (batchUuid) => (await result(
    await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batchUuid, include_items: true } }), 'batch detail')).batch;
  const loadJobs = async () => (await result(
    await api.get(`${PP}provider-job/list`, { params: { limit: 100, offset: 0 } }), 'job list')).list
    .filter((job) => job.provider_credential_uuid === simplePay.uuid && job.operation_type !== 'preview');
  const actionStatus = async (uuid) => result(
    await api.post(`${PP}payroll-import/get-action-status`, { data: { action_uuid: uuid } }), 'action status');

  async function withBatch(check) {
    const name = `qa-SO-4735-${new Date().toISOString().replace(/[-:TZ.]/g, '')}`;
    const { batch } = await result(await api.createBatch({ name, client_batch_reference: name }), 'batch');
    try {
      await check(batch.batch_uuid);
    } finally {
      await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batch.batch_uuid } });
    }
  }

  // The key may be shared with other runs: the action of this batch is the one whose result names it.
  // A queued action has no result yet, so it is looked up until a job has started.
  async function ownAction(batchUuid, known) {
    for (let i = 0; i < 240; i += 1) {
      const uuids = new Set((await loadJobs()).filter((job) => !known.has(job.job_uuid)).map((job) => job.action_uuid));
      for (const uuid of uuids) {
        if ((await actionStatus(uuid)).result?.batch_uuid === batchUuid) return uuid;
      }
      await sleep(500);
    }
    throw new Error('No load action of this batch');
  }

  // Loads the pay runs with one request and returns the finished import records and their action.
  async function load(batchUuid, runIds) {
    const known = new Set((await loadJobs()).map((job) => job.job_uuid));
    await result(await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: {
      batch_uuid: batchUuid,
      provider_credential_uuid: simplePay.uuid,
      payroll_list: runIds.map((id) => ({ payment_run_id: id })),
    } }), 'load');
    const actionUuid = await ownAction(batchUuid, known);
    const jobs = (await loadJobs()).filter((job) => job.action_uuid === actionUuid);
    expect(jobs, 'one job per pay run').toHaveLength(runIds.length);

    let action;
    for (let i = 0; i < 240; i += 1) {
      action = await actionStatus(actionUuid);
      if (ACTION_FINAL.includes(action.status)) break;
      await sleep(500);
    }
    expect(ACTION_FINAL, 'the action is closed').toContain(action.status);
    // The action is closed in the transaction of its last job, so no record may still be in progress
    const imports = (await detail(batchUuid)).payroll_imports.filter((item) => runIds.includes(String(item.payment_run_id)));
    expect(imports, 'one import record per pay run').toHaveLength(runIds.length);
    for (const item of imports) expect(FINAL, 'the record is closed with its action').toContain(item.status);
    return { actionUuid, imports };
  }

  async function expectActionMatchesRecords(actionUuid, imports) {
    const expected = imports.every((item) => item.status === 'completed') ? 'completed' : 'completed_with_errors';
    // A stale recount of the slower job would come after the first final status
    for (let i = 0; i < 5; i += 1) {
      expect((await actionStatus(actionUuid)).status, 'the action agrees with its records').toBe(expected);
      await sleep(2_000);
    }
  }

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
    const { list } = await result(await api.get(`${PP}provider-credential/get-list`, { params: { provider_code: 'simplepay', limit: 100, offset: 0 } }), 'keys');
    for (const credential of list.filter((item) => item.is_active)) {
      const runs = await api.get(`${PP}payroll-import/pay-run-list`, { params: { provider_credential_uuid: credential.uuid } });
      simplePay = simplePay || credential;
      if (runs.ok()) {
        simplePay = credential;
        payRuns = (await runs.json()).result.pay_run_list.pay_run_list;
        break;
      }
    }
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
  });

  test('TC1: two loaded pay runs — the action status follows the records in every round', async () => {
    test.skip(payRuns.length < 2, 'Needs a SimplePay key with at least two pay runs');
    const runIds = payRuns.slice(0, 2).map((run) => String(run.payment_run_id));
    for (let round = 1; round <= ROUNDS; round += 1) {
      await test.step(`round ${round}`, () => withBatch(async (batchUuid) => {
        const { actionUuid, imports } = await load(batchUuid, runIds);
        for (const item of imports) expect(item.status, 'the pay run is loaded').not.toBe('failed');
        await expectActionMatchesRecords(actionUuid, imports);
      }));
    }
  });

  test('TC2: two failed pay runs — closed with errors, and both can be loaded again', async () => {
    await withBatch(async (batchUuid) => {
      const first = await load(batchUuid, MISSING_RUNS);
      for (const item of first.imports) expect(item.status, 'the import failed').toBe('failed');
      await expectActionMatchesRecords(first.actionUuid, first.imports);

      // The idempotency key is released with the action, so the same request starts a new one
      const second = await load(batchUuid, MISSING_RUNS);
      expect(second.actionUuid, 'a new action').not.toBe(first.actionUuid);
      await expectActionMatchesRecords(second.actionUuid, second.imports);
      const batch = await detail(batchUuid);
      expect(batch.payroll_imports, 'the records are reused, not duplicated').toHaveLength(MISSING_RUNS.length);
      expect(Number(batch.total_count || 0), 'no lines from failed imports').toBe(0);
    });
  });

  test('TC3: the same load sent twice at once — one action, no duplicated lines', async () => {
    test.skip(payRuns.length < 2, 'Needs a SimplePay key with at least two pay runs');
    const runIds = payRuns.slice(0, 2).map((run) => String(run.payment_run_id));
    await withBatch(async (batchUuid) => {
      const known = new Set((await loadJobs()).map((job) => job.job_uuid));
      const send = () => api.post(`${PP}payroll-import/load-into-draft-batch`, { data: {
        batch_uuid: batchUuid,
        provider_credential_uuid: simplePay.uuid,
        payroll_list: runIds.map((id) => ({ payment_run_id: id })),
      } });
      const responses = await Promise.all([send(), send()]);
      expect(responses.some((response) => response.ok()), 'a request is accepted').toBeTruthy();
      const actionUuid = await ownAction(batchUuid, known);
      await expect.poll(async () => (await actionStatus(actionUuid)).status, { timeout: 120_000 }).toBe('completed');

      expect((await loadJobs()).filter((job) => job.action_uuid === actionUuid), 'one job per pay run').toHaveLength(runIds.length);
      const batch = await detail(batchUuid);
      expect(batch.payroll_imports, 'one record per pay run').toHaveLength(runIds.length);
      const created = batch.payroll_imports.reduce((sum, item) => sum + item.created_line_count, 0);
      expect(created, 'lines are loaded').toBeGreaterThan(0);
      expect(Number(batch.total_count), 'every line is loaded once').toBe(created);
    });
  });
});
