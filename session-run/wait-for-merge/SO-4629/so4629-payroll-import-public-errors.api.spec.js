// WAIT FOR MERGE: SO-4629 — a failed payroll import shows the organisation a public message only: the job, the
// action and the import record carry the same text without error codes, log messages or the provider's answer.
// Needs the epic branch of SO-2705 on the stand and a SimplePay key the provider rejects. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4629 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4629: import follow-ups live in the SO-2705 epic branch (README.md)');

const PP = '/v1/payout-platform/';
const RUN_ID = '7676328';
const FINAL = ['failed', 'completed', 'completed_with_errors'];
// Error code, wrapped error chain, provider answer, database text: none of it is for the organisation.
const TECHNICAL = /auth\.apikey|http_client|request failed|status=\d|HTTP Code|SQLSTATE|pgconn|<-|DetailOnlyTest|\bparams?\b/i;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-4629 public error texts of a failed payroll import', () => {
  test.describe.configure({ timeout: 300_000 });

  let api;
  let simplePay;

  const result = async (response, label) => {
    expect(response.ok(), label).toBeTruthy();
    return (await response.json()).result;
  };
  const finishedAction = async (actionUuid) => {
    let status;
    for (let i = 0; i < 20; i += 1) {
      await sleep(2_000);
      status = await result(await api.post(`${PP}payroll-import/get-action-status`, { data: { action_uuid: actionUuid } }), 'action status');
      if (FINAL.includes(status.status)) break;
    }
    expect(FINAL, 'the action is finished').toContain(status.status);
    return status;
  };
  const jobOf = async (actionUuid) => {
    const { list } = await result(await api.get(`${PP}provider-job/list`, { params: { limit: 100, offset: 0 } }), 'job list');
    const listed = list.find((job) => job.action_uuid === actionUuid);
    expect(listed, 'the job of the action is listed').toBeTruthy();
    const job = await result(await api.get(`${PP}provider-job/get-status`, { params: { job_uuid: listed.job_uuid } }), 'job status');
    return { listed, job };
  };
  const expectPublic = (message, label) => {
    expect.soft(message, `${label}: a message is given`).toBeTruthy();
    expect.soft(message, `${label}: no technical text`).not.toMatch(TECHNICAL);
  };

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
    const { list } = await result(await api.get(`${PP}provider-credential/get-list`, { params: { provider_code: 'simplepay', limit: 100, offset: 0 } }), 'keys');
    simplePay = list.find((credential) => credential.is_active);
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
    const runs = await api.get(`${PP}payroll-import/pay-run-list`, { params: { provider_credential_uuid: simplePay.uuid } });
    test.skip(runs.ok(), 'SimplePay accepts the key: the failed import is not reachable');
  });

  test('TC1: failed preview — action and job carry the same public message', async () => {
    const { action_list: [action] } = await result(await api.post(`${PP}payroll-import/preview`,
      { data: { provider_credential_uuid: simplePay.uuid, payment_run_id: RUN_ID } }), 'preview');
    const status = await finishedAction(action.action_uuid);
    const { listed, job } = await jobOf(action.action_uuid);
    expectPublic(status.error_message, 'action');
    expectPublic(job.error_message, 'job');
    expectPublic(listed.error_message, 'job in the list');
    expect.soft(job.error_message, 'job and action agree').toBe(status.error_message);
  });

  test('TC2: failed load — import, action and job carry the same public message, a repeat keeps one import', async () => {
    test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true', 'Set ALLOW_MUTATING_BATCH_TESTS=true to create a draft batch');
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const { batch } = await result(await api.createBatch({ name: `qa-SO-4629-${stamp}`, client_batch_reference: `qa-SO-4629-${stamp}` }), 'batch');
    const load = async () => result(await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: {
      batch_uuid: batch.batch_uuid, provider_credential_uuid: simplePay.uuid, payroll_list: [{ payment_run_id: RUN_ID }] } }), 'load');
    const loadJobs = async () => (await result(await api.get(`${PP}provider-job/list`, { params: { limit: 100, offset: 0 } }), 'job list')).list
      .filter((job) => job.provider_credential_uuid === simplePay.uuid && job.operation_type !== 'preview');
    const detailOf = async () => (await result(await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batch.batch_uuid } }), 'batch detail')).batch;
    try {
      for (const attempt of ['first load', 'repeated load']) {
        const known = new Set((await loadJobs()).map((job) => job.job_uuid));
        await load();
        let detail;
        for (let i = 0; i < 20; i += 1) {
          await sleep(2_000);
          detail = await detailOf();
          if (detail.payroll_imports.every((item) => FINAL.includes(item.status))) break;
        }
        expect(detail.payroll_imports, `${attempt}: one import per pay run`).toHaveLength(1);
        const [item] = detail.payroll_imports;
        expect(item, attempt).toMatchObject({ status: 'failed', created_line_count: 0 });
        expect(detail, attempt).toMatchObject({ status: 'draft', total_count: 0 });
        expectPublic(item.error_message, `${attempt}, import`);

        // The import does not name its action: the job of this load is the new one of the key since the load began.
        const jobs = (await loadJobs()).filter((job) => !known.has(job.job_uuid));
        expect(jobs.length, `${attempt}: the job of the load is listed`).toBeGreaterThan(0);
        for (const job of jobs) expectPublic(job.error_message, `${attempt}, job`);
      }
    } finally {
      await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batch.batch_uuid } });
    }
  });
});
