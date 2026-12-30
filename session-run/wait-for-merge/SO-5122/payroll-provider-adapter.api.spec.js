// WAIT FOR MERGE: SO-5122 — payroll import goes through a provider adapter chosen by the credential's
// provider code. Checks what does not need a live SimplePay: a credential without an adapter (Xero),
// an inactive SimplePay credential, payment_run_id validation, unknown uuids, and the path where
// SimplePay rejects the key (401). Runs on test (PLATFORM_ENV=dev) and stage. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO5122 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-5122: payroll provider adapter, regress after merge (README.md)');

const PR = '/v1/payout-platform/payroll-import/';
const NOT_EXISTING_UUID = '01a28069-0000-7000-8000-000000000000';
const RUN_ID = 7676328;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function expectError(response, { code, field, message }, label) {
  expect(response.status(), `${label}: HTTP status`).toBe(400);
  const error = (await response.json()).error;
  expect(error.code, `${label}: error code`).toBe(code);
  if (field !== undefined) expect(error.field, `${label}: error field`).toBe(field);
  if (message) expect(error.detail, `${label}: error text`).toContain(message);
}

test.describe('SO-5122 payroll import behind a provider adapter', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  let api;
  let credentials;
  const byCode = (code, active) => credentials.filter((c) => c.provider_code === code && c.is_active === active);

  const payRunList = (uuid) => api.get(`${PR}pay-run-list`,
    { params: uuid === undefined ? {} : { provider_credential_uuid: uuid } });
  const preview = (data) => api.post(`${PR}preview`, { data });
  const load = (data) => api.post(`${PR}load-into-draft-batch`, { data });

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    // PLATFORM_ACCESS_TOKEN reuses a live session: the OTP of a shared user can be requested once per ~6 min.
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({
      email: requiredEnv('PLATFORM_USER_EMAIL'),
      password: requiredEnv('PLATFORM_USER_PASSWORD'),
      otpCode: testOtp(),
    });
    const list = await api.get('/v1/payout-platform/provider-credential/get-list', { params: { limit: 100, offset: 0 } });
    expect(list.ok(), 'provider credential list').toBeTruthy();
    credentials = (await list.json()).result.list;
  });

  test('TC7: a credential without a payroll adapter (Xero) is refused on every payroll endpoint', async () => {
    const xero = byCode('xero', true)[0];
    test.skip(!xero, 'No active Xero credential in the organisation');
    const expected = { code: 'invalid_value', field: 'provider_credential_uuid',
      message: 'Provider credential does not support payroll import' };
    await expectError(await payRunList(xero.uuid), expected, 'pay-run-list');
    await expectError(await preview({ provider_credential_uuid: xero.uuid, payment_run_id: RUN_ID }), expected, 'preview');
    // Credential is checked before the batch: a not existing batch still gets the credential error.
    await expectError(await load({ provider_credential_uuid: xero.uuid, batch_uuid: NOT_EXISTING_UUID,
      payroll_list: [{ payment_run_id: RUN_ID }] }), expected, 'load-into-draft-batch');
  });

  test('TC11: an inactive SimplePay credential is refused before the pay run id is checked', async () => {
    const inactive = byCode('simplepay', false)[0];
    test.skip(!inactive, 'No inactive SimplePay credential in the organisation');
    const expected = { code: 'invalid_value', field: 'provider_credential_uuid', message: 'Provider credential must be active' };
    await expectError(await payRunList(inactive.uuid), expected, 'pay-run-list');
    await expectError(await preview({ provider_credential_uuid: inactive.uuid, payment_run_id: 'abc' }), expected, 'preview');
    await expectError(await load({ provider_credential_uuid: inactive.uuid, batch_uuid: NOT_EXISTING_UUID,
      payroll_list: [{ payment_run_id: RUN_ID }] }), expected, 'load-into-draft-batch');
  });

  test('TC8: SimplePay payment_run_id is validated before the provider is called', async () => {
    const simplePay = byCode('simplepay', true)[0];
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
    const rejected = ['0', '-1', '"abc"', '"007"', '"+5"', '" 7676328"', '""', 'null', '"9223372036854775808"'];
    for (const raw of rejected) {
      const response = await api.post(`${PR}preview`, {
        data: `{"provider_credential_uuid":"${simplePay.uuid}","payment_run_id":${raw}}`,
        headers: { 'Content-Type': 'application/json' },
      });
      await expectError(response, { code: 'invalid_value', field: 'payment_run_id' }, `preview payment_run_id=${raw}`);
    }
    for (const raw of ['1.5', 'true', '{}', '9223372036854775808']) {
      const response = await api.post(`${PR}preview`, {
        data: `{"provider_credential_uuid":"${simplePay.uuid}","payment_run_id":${raw}}`,
        headers: { 'Content-Type': 'application/json' },
      });
      expect(response.status(), `preview payment_run_id=${raw}`).toBe(400);
      expect((await response.json()).error.sub_code, `preview payment_run_id=${raw}`).toBe('malformed_body');
    }
    for (const payrollList of [[], null]) {
      await expectError(await load({ provider_credential_uuid: simplePay.uuid, batch_uuid: NOT_EXISTING_UUID,
        payroll_list: payrollList }), { code: 'invalid_value', field: 'payroll_list' }, `load payroll_list=${JSON.stringify(payrollList)}`);
    }
    // payment_run_id inside payroll_list is checked after the batch: see TC9, which has a real draft batch.
  });

  test('TC12/TC13/TC14: unknown or empty uuids answer 400 without 500', async () => {
    const simplePay = byCode('simplepay', true)[0];
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
    await expectError(await payRunList(undefined), { code: 'invalid_value', field: 'provider_credential_uuid' }, 'pay-run-list without uuid');
    await expectError(await payRunList(''), { code: 'invalid_value', field: 'provider_credential_uuid' }, 'pay-run-list empty uuid');
    for (const uuid of [NOT_EXISTING_UUID, 'not-a-uuid', simplePay.uuid.toUpperCase()]) {
      await expectError(await payRunList(uuid), { code: 'not_found' }, `pay-run-list ${uuid}`);
      await expectError(await preview({ provider_credential_uuid: uuid, payment_run_id: RUN_ID }), { code: 'not_found' }, `preview ${uuid}`);
    }
    await expectError(await load({ provider_credential_uuid: simplePay.uuid, batch_uuid: NOT_EXISTING_UUID,
      payroll_list: [{ payment_run_id: RUN_ID }] }), { code: 'not_found', field: 'batch_uuid' }, 'load into not existing batch');
    await expectError(await load({ provider_credential_uuid: simplePay.uuid, batch_uuid: '',
      payroll_list: [{ payment_run_id: RUN_ID }] }), { code: 'invalid_value', field: 'batch_uuid' }, 'load with empty batch');
    for (const actionUuid of [NOT_EXISTING_UUID, 'abc']) {
      await expectError(await api.post(`${PR}get-action-status`, { data: { action_uuid: actionUuid } }),
        { code: 'not_found' }, `get-action-status ${actionUuid}`);
    }
    await expectError(await api.post(`${PR}get-action-status`, { data: { action_uuid: '' } }),
      { code: 'invalid_value', field: 'action_uuid' }, 'get-action-status empty');
  });

  test('TC9: SimplePay rejecting the key (401) fails the action and leaves the draft batch empty', async () => {
    test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true', 'Set ALLOW_MUTATING_BATCH_TESTS=true to create a draft batch');
    const simplePay = byCode('simplepay', true)[0];
    test.skip(!simplePay, 'No active SimplePay credential in the organisation');
    const listResponse = await payRunList(simplePay.uuid);
    test.skip(listResponse.ok(), 'SimplePay accepts the key: the 401 path is not reachable, the live import is covered by BATCH-PAYROLL-004');
    expect(listResponse.status(), 'pay-run-list with a rejected key').toBe(400);
    expect((await listResponse.json()).error.detail).toContain('401');

    const action = (await (await preview({ provider_credential_uuid: simplePay.uuid, payment_run_id: String(RUN_ID) })).json())
      .result.action_list[0];
    let status;
    for (let i = 0; i < 15; i += 1) {
      await sleep(2_000);
      status = (await (await api.post(`${PR}get-action-status`, { data: { action_uuid: action.action_uuid } })).json()).result;
      if (!['queued', 'processing'].includes(status.status)) break;
    }
    expect(status.operation_type).toBe('preview');
    expect(['failed', 'completed_with_errors']).toContain(status.status);
    expect(status.error_message).toContain('401');
    expect(status.preview).toBeNull();

    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const batch = (await (await api.createBatch({ name: `QA SO-5122 ${stamp}`, client_batch_reference: `QA-SO5122-${stamp}` })).json())
      .result.batch;
    await expectError(await load({ provider_credential_uuid: simplePay.uuid, batch_uuid: batch.batch_uuid,
      payroll_list: [{ payment_run_id: RUN_ID }, { payment_run_id: 'abc' }] }),
    { code: 'invalid_value', field: 'payment_run_id' }, 'load with one bad id');
    // The same run twice, as a number and as a string, and in parallel: one import per run.
    const loads = await Promise.all([RUN_ID, String(RUN_ID)].map((id) => load({
      provider_credential_uuid: simplePay.uuid, batch_uuid: batch.batch_uuid, payroll_list: [{ payment_run_id: id }],
    })));
    for (const response of loads) expect(response.ok(), 'load-into-draft-batch').toBeTruthy();
    let detail;
    for (let i = 0; i < 15; i += 1) {
      await sleep(2_000);
      detail = (await (await api.get('/v1/payout-platform/batch/get-by-uuid', { params: { batch_uuid: batch.batch_uuid } })).json())
        .result.batch;
      if (detail.payroll_imports.every((item) => !['queued', 'processing'].includes(item.status))) break;
    }
    expect(detail.payroll_imports).toHaveLength(1);
    expect(detail.payroll_imports[0].payment_run_id).toBe(String(RUN_ID));
    expect(detail.payroll_imports[0].status).toBe('failed');
    expect(detail.payroll_imports[0].error_message).toContain('401');
    expect(detail.status).toBe('draft');
    expect(detail.total_count).toBe(0);
    await api.post('/v1/payout-platform/batch/status/mark-deleted', { data: { batch_uuid: batch.batch_uuid } });
  });
});
