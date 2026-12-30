// WAIT FOR MERGE: SO-4736 — the status of a payroll load action returns its own counters, equal to the statuses of
// the import records, instead of the fields of one job. Needs the epic branch of SO-2705 on the stand. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4736 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4736: load action counters live in the SO-2705 epic branch (README.md)');
test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true',
  'Set ALLOW_MUTATING_BATCH_TESTS=true to create a draft batch');

const PP = '/v1/payout-platform/';
const FINAL = ['failed', 'completed', 'completed_with_errors'];
// Pay runs SimplePay does not have: their import must fail with any key.
const MISSING_RUNS = ['999999901', '999999902'];
const RESULT_FIELDS = ['batch_uuid', 'completed_count', 'completed_with_errors_count', 'failed_count',
  'processing_count', 'queued_count', 'total_requested_count'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-4736 counters in the status of a payroll load action', () => {
  test.describe.configure({ timeout: 300_000 });

  let api;
  let simplePay;
  let payRuns = null; // null: SimplePay rejects the key

  const result = async (response, label) => {
    expect(response.ok(), label).toBeTruthy();
    return (await response.json()).result;
  };
  const jobs = async () => (await result(await api.get(`${PP}provider-job/list`, { params: { limit: 100, offset: 0 } }), 'job list')).list
    .filter((job) => job.provider_credential_uuid === simplePay.uuid && job.operation_type !== 'preview');

  async function loadAndCheck(runIds, check) {
    const name = `qa-SO-4736-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;
    const { batch } = await result(await api.createBatch({ name, client_batch_reference: name }), 'batch');
    try {
      const known = new Set((await jobs()).map((job) => job.job_uuid));
      await result(await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: {
        batch_uuid: batch.batch_uuid,
        provider_credential_uuid: simplePay.uuid,
        payroll_list: runIds.map((id) => ({ payment_run_id: id })),
      } }), 'load');

      let imports;
      for (let i = 0; i < 60; i += 1) {
        await sleep(3_000);
        imports = (await result(await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batch.batch_uuid } }), 'batch detail'))
          .batch.payroll_imports;
        if (imports.length === runIds.length && imports.every((item) => FINAL.includes(item.status))) break;
      }
      expect(imports, 'one import record per pay run').toHaveLength(runIds.length);
      for (const item of imports) expect(FINAL, 'the import is finished').toContain(item.status);

      // The stand is shared: another load may run on the same key, so the action is found by its batch.
      const newJobs = (await jobs()).filter((job) => !known.has(job.job_uuid));
      const own = [];
      for (const actionUuid of new Set(newJobs.map((job) => job.action_uuid))) {
        const status = await result(await api.post(`${PP}payroll-import/get-action-status`, { data: { action_uuid: actionUuid } }), 'action status');
        if (status.result && status.result.batch_uuid === batch.batch_uuid) own.push(status);
      }
      expect(own, 'one action holds the whole load').toHaveLength(1);
      const [action] = own;
      const loadJobs = newJobs.filter((job) => job.action_uuid === action.action_uuid);
      expect(loadJobs, 'one job per pay run').toHaveLength(runIds.length);
      console.log('action result', JSON.stringify({ status: action.status, result: action.result }));
      const count = (status) => imports.filter((item) => item.status === status).length;
      expect.soft(Object.keys(action.result).sort(), 'the fields of the action, not of a job').toEqual(RESULT_FIELDS);
      expect.soft(action.result, 'the counters equal the import records').toMatchObject({
        batch_uuid: batch.batch_uuid,
        total_requested_count: runIds.length,
        queued_count: 0,
        processing_count: 0,
        completed_count: count('completed'),
        completed_with_errors_count: count('completed_with_errors'),
        failed_count: count('failed'),
      });
      expect.soft(action.status).toBe(count('completed') === runIds.length ? 'completed' : 'completed_with_errors');

      const statuses = [];
      for (const { job_uuid: jobUuid } of loadJobs) {
        statuses.push(await result(await api.get(`${PP}provider-job/get-status`, { params: { job_uuid: jobUuid } }), 'job status'));
      }
      for (const job of statuses.filter((item) => item.job_status === 'failed')) {
        expect.soft(job.result, 'a failed job has no result').toBeNull();
      }
      check({ batch, imports, statuses });
    } finally {
      // Lines of a deleted batch stay queued and block archiving of their recipients, so they go first.
      const detail = await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batch.batch_uuid, include_items: true } });
      const lines = detail.ok() ? (await detail.json()).result.batch.draft_line_items || [] : [];
      for (const line of lines) await api.post(`${PP}batch/draft-line/delete`, { data: { line_uuid: line.line_uuid } });
      await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batch.batch_uuid } });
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

  test('TC1: one pay run loaded, one failed — total 2, failed 1, the loaded one counted', async () => {
    test.skip(!payRuns || !payRuns.length, 'Needs a SimplePay key with at least one pay run');
    await loadAndCheck([String(payRuns[0].payment_run_id), MISSING_RUNS[0]], ({ batch, imports, statuses }) => {
      expect(imports.filter((item) => item.status === 'failed'), 'exactly one import failed').toHaveLength(1);
      const loaded = imports.find((item) => item.status !== 'failed');
      const succeeded = statuses.filter((job) => job.job_status === 'succeeded');
      expect(succeeded, 'exactly one job succeeded').toHaveLength(1);
      expect(succeeded[0].result, 'the job returns its own result').toMatchObject({
        batch_uuid: batch.batch_uuid,
        created_line_count: loaded.created_line_count,
        skipped_line_count: loaded.skipped_line_count,
      });
    });
  });

  test('TC2: both pay runs failed — total 2, failed 2', async () => {
    await loadAndCheck(MISSING_RUNS, ({ imports }) => {
      expect(imports.every((item) => item.status === 'failed'), 'both imports failed').toBeTruthy();
    });
  });

  test('TC4: both pay runs loaded — total 2, failed 0', async () => {
    test.skip(!payRuns || payRuns.length < 2, 'Needs a SimplePay key with at least two pay runs');
    await loadAndCheck(payRuns.slice(0, 2).map((run) => String(run.payment_run_id)), ({ imports, statuses }) => {
      expect(imports.some((item) => item.status === 'failed'), 'no import failed').toBeFalsy();
      expect(statuses.every((job) => job.job_status === 'succeeded' && job.result), 'every job returns its own result').toBeTruthy();
    });
  });
});
