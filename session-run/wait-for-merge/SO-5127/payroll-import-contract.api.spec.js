// WAIT FOR MERGE: SO-5127 — payroll import contract the shared pay run picker relies on: the import record of a
// batch carries payment_run_name and the public error (error_code, error_sub_code, error_field), payment_run_id
// comes back as a string, the provider keys are filtered by provider_code, and load-into-draft-batch takes
// add_other_payment_method_lines only as a bool. Runs on test (PLATFORM_ENV=dev). See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO5127 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-5127: provider-neutral pay run picker, regress after merge (README.md)');

const PP = '/v1/payout-platform/';
const IMPORT_KEYS = ['import_uuid', 'provider_credential_uuid', 'payment_run_id', 'status', 'created_line_count',
  'skipped_line_count', 'warning_list', 'payment_run_name', 'error_code', 'error_sub_code', 'error_field'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-5127 payroll import contract of the pay run picker', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  let api;
  let credentials;

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
    credentials = (await (await api.get(`${PP}provider-credential/get-list`, { params: { limit: 100, offset: 0 } })).json()).result.list;
  });

  test('TC1: earlier imports come back with the new fields and a string payment_run_id', async () => {
    let found;
    for (let offset = 0; offset < 1000 && !found; offset += 100) {
      const list = (await (await api.get(`${PP}batch/get-list`, { params: { limit: 100, offset } })).json()).result.list;
      if (!list.length) break;
      found = list.find((b) => (b.payroll_imports || []).some((i) => i.status === 'completed'));
    }
    test.skip(!found, 'No batch with a finished payroll import in the organisation');
    const detail = (await (await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: found.batch_uuid } })).json()).result.batch;
    for (const item of detail.payroll_imports) {
      for (const key of IMPORT_KEYS) expect(Object.keys(item), `import ${item.import_uuid}`).toContain(key);
      expect(typeof item.payment_run_id).toBe('string');
      expect(item.payment_run_id).toMatch(/^\S+$/);
    }
  });

  test('TC4: provider keys are filtered by provider_code, the source block asks for simplepay and payspace apart', async () => {
    for (const code of ['simplepay', 'payspace', 'xero']) {
      const response = await api.get(`${PP}provider-credential/get-list`, { params: { provider_code: code } });
      expect(response.ok(), `get-list provider_code=${code}`).toBeTruthy();
      const list = (await response.json()).result.list;
      expect(list.every((c) => c.provider_code === code), `only ${code} keys`).toBeTruthy();
      expect(list.length).toBe(credentials.filter((c) => c.provider_code === code).length);
    }
  });

  test('TC11: add_other_payment_method_lines takes a bool only; a rejected key leaves a failed import without a public code', async () => {
    test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true', 'Set ALLOW_MUTATING_BATCH_TESTS=true to create a draft batch');
    const simplePay = credentials.find((c) => c.provider_code === 'simplepay' && c.is_active);
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
    const runList = await api.get(`${PP}payroll-import/pay-run-list`, { params: { provider_credential_uuid: simplePay.uuid } });
    test.skip(runList.ok(), 'SimplePay accepts the key: the rejected-key path is not reachable');

    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const batch = (await (await api.createBatch({ name: `QA SO-5127 API ${stamp}`, client_batch_reference: `QA-SO5127-API-${stamp}` })).json())
      .result.batch;
    try {
      const body = (extra, id = 7676328) => ({ batch_uuid: batch.batch_uuid, provider_credential_uuid: simplePay.uuid,
        payroll_list: [{ payment_run_id: id }], ...extra });
      for (const bad of ['yes', 1, 'true']) {
        const response = await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: body({ add_other_payment_method_lines: bad }) });
        expect(response.status(), `add_other_payment_method_lines=${JSON.stringify(bad)}`).toBe(400);
        expect((await response.json()).error.sub_code).toBe('malformed_body');
      }
      const waitFinished = async () => {
        let detail;
        for (let i = 0; i < 15; i += 1) {
          await sleep(2_000);
          detail = (await (await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batch.batch_uuid } })).json()).result.batch;
          if (detail.payroll_imports.every((item) => !['queued', 'processing'].includes(item.status))) return detail;
        }
        return detail;
      };
      const accepted = [[{ add_other_payment_method_lines: false }, 7676328], [{ add_other_payment_method_lines: null }, '7676329'], [{}, 7676330]];
      for (const [extra, id] of accepted) {
        const response = await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: body(extra, id) });
        expect(response.ok(), `load ${JSON.stringify(extra)}`).toBeTruthy();
      }
      let detail = await waitFinished();
      expect(detail.payroll_imports.map((i) => i.payment_run_id).sort()).toEqual(['7676328', '7676329', '7676330']);
      for (const item of detail.payroll_imports) {
        expect(item).toMatchObject({ status: 'failed', payment_run_name: null, created_line_count: 0 });
        // auth.apikey has no public form: the API masks it as a plain bad request, the record keeps no code.
        expect(item.error_code).toBeNull();
        expect(item.error_message).toContain('401');
      }
      // A failed run may be loaded again (the picker keeps it selectable): still one record per run.
      expect((await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: body({}, '7676328') })).ok()).toBeTruthy();
      detail = await waitFinished();
      expect(detail.payroll_imports).toHaveLength(3);
      expect(detail.status).toBe('draft');
      expect(detail.total_count).toBe(0);
    } finally {
      await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batch.batch_uuid } });
    }
  });
});
