// WAIT FOR MERGE: SO-4614 — a Xero bill whose attached PDF total differs from the bill takes nothing
// from the PDF; a matching PDF still fills the gaps. Runs only on STAGE (preprod-lightweight) with a live
// Xero connection and the bills described in README.md. Read-only towards money: Pull from Xero only.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4614 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4614: needs STAGE with a live Xero connection and prepared bills (README.md)');

const XERO_CONNECTION_NAME = optionalEnv('SO4614_XERO_CONNECTION_NAME', 'Payout QA SO-4591');
const POLL_MS = 10_000;
const POLL_TRIES = 18;

const stageOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const warningCodes = (record) => (record.parsed_data?.warnings || []).map((w) => w.code);
const warning = (record, code) => (record.parsed_data?.warnings || []).find((w) => w.code === code);

test.describe('SO-4614 Xero bill vs attached PDF total', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  let api;
  let apiContext;
  let records;

  test.beforeAll(async () => {
    apiContext = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(apiContext);
    await api.loginWithOtp({
      email: requiredEnv('PLATFORM_USER_EMAIL'),
      password: requiredEnv('PLATFORM_USER_PASSWORD'),
      otpCode: stageOtp(),
    });

    const credentials = await (await api.get('/v1/payout-platform/provider-credential/get-list',
      { params: { provider_code: 'xero' } })).json();
    const connection = credentials.result.list.find((c) => c.name === XERO_CONNECTION_NAME && c.is_active);
    expect(connection, `active Xero connection "${XERO_CONNECTION_NAME}"`).toBeTruthy();
    expect(connection.needs_reconnect_for_attachments, 'attachments scope granted').toBe(false);

    const enqueue = await api.post('/v1/payout-platform/invoice-inbox/import-from-xero',
      { data: { provider_credential_uuid: connection.uuid } });
    expect(enqueue.ok(), 'import-from-xero').toBeTruthy();
    const actionUuid = (await enqueue.json()).result.action.provider_action_uuid;

    let action;
    for (let i = 0; i < POLL_TRIES; i += 1) {
      action = (await (await api.post('/v1/payout-platform/payroll-import/get-action-status',
        { data: { action_uuid: actionUuid } })).json()).result;
      if (['completed', 'failed'].includes(action.status)) break;
      await sleep(POLL_MS);
    }
    expect(action.status, 'Xero import action').toBe('completed');
    expect(action.summary.errors).toEqual([]);

    const wanted = ['QA4614-BANK.pdf', 'QA4614-MATCH.pdf', 'QA4614-DUE.pdf', 'QA4614-CENT.pdf'];
    for (let i = 0; i < POLL_TRIES; i += 1) {
      const list = (await (await api.get('/v1/payout-platform/invoice-inbox/list',
        { params: { limit: '50' } })).json()).result.list;
      records = Object.fromEntries(wanted.map((name) => [name, list.find((r) => r.filename === name)]));
      const settled = Object.values(records).every((r) => r && ['done', 'failed'].includes(r.parse_status));
      if (settled) break;
      await sleep(POLL_MS);
    }
    for (const name of wanted) {
      expect(records[name], `inbox record ${name} (prepared Xero bill, README.md)`).toBeTruthy();
      expect(records[name].source).toBe('xero');
      expect(records[name].file_origin).toBe('xero_attachment');
      expect(records[name].parse_status).toBe('done');
    }
  });

  test.afterAll(async () => {
    await apiContext?.dispose();
  });

  test('TC1/TC5: PDF total differs from the bill — nothing is taken from the PDF', async () => {
    const r = records['QA4614-BANK.pdf'];
    const p = r.parsed_data;
    const mismatch = warning(r, 'ml_total_mismatch');
    expect(mismatch, 'ml_total_mismatch warning').toBeTruthy();
    expect(mismatch.params).toMatchObject({ total: '400.00', ml_total: '450.00' });
    expect(p.supplier.vat_number ?? '', 'VAT not taken from PDF').toBe('');
    expect(p.supplier.company_reg_number ?? '', 'reg number not taken from PDF').toBe('');
    expect(p.supplier.name).toBe('QA4614 Cedar Bank');
    expect(p.invoice_number).toBe('QA4614-BANK');
    expect(p.due_date).toBe('2027-01-15');
    expect(p.po_reference ?? '').toBe('');
    expect(p.recipient ?? null).toBeNull();
    expect(p.financial.total_incl_vat).toBe(400);
    expect(p.financial.vat_rates ?? []).toEqual([]);
    expect(p.supplier.bank.account_number, 'bank stays from Xero').toBe('1100446140');
    expect(warning(r, 'ml_bank_mismatch')?.params).toMatchObject({ account_number: '1100446140' });
    expect(r.invoice_amount).toBe('400.00');
  });

  test('TC2: PDF total matches the bill — gaps are filled from the PDF', async () => {
    const r = records['QA4614-MATCH.pdf'];
    expect(warningCodes(r)).not.toContain('ml_total_mismatch');
    expect(r.parsed_data.supplier.vat_number).toBe('4730281956');
    expect(r.parsed_data.supplier.company_reg_number).toBe('2019/482731/07');
    expect(r.invoice_amount).toBe('230.00');
  });

  test('TC3: PDF shows the amount due of a part-paid bill — gaps are filled from the PDF', async () => {
    const r = records['QA4614-DUE.pdf'];
    expect(warningCodes(r)).toContain('ml_total_is_amount_due');
    expect(warningCodes(r)).not.toContain('ml_total_mismatch');
    expect(r.parsed_data.supplier.vat_number).toBe('4730281956');
    expect(r.invoice_amount).toBe('600.00');
  });

  test('TC4: one-cent difference is a match — gaps are filled from the PDF', async () => {
    const r = records['QA4614-CENT.pdf'];
    expect(warningCodes(r)).not.toContain('ml_total_mismatch');
    expect(r.parsed_data.supplier.vat_number).toBe('4730281956');
    expect(r.invoice_amount).toBe('300.00');
  });
});
