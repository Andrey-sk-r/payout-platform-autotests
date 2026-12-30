// WAIT FOR MERGE: SO-4237 — the invoice inbox upload is charged to the organisation (fee catalog
// invoice_intake_manual_upload, route org_to_platform): one invoice_intake_fee debit per received document,
// none at a zero rate, none back on archive. Runs on DEV/test, org SOLmate. Mutates money: R1 test fees
// from the SOLmate tenant account, under ALLOW_MUTATING_BATCH_TESTS=true. The rate is set by a short
// update-config override and always restored (restore-config before, after and in finally).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4237 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4237: charges R1 test fees; needs RUN_SO4237=true and ALLOW_MUTATING_BATCH_TESTS=true');

const FEE_KEY = 'invoice_intake_manual_upload';
const TEST_RATE = '1';
const PDF = fs.readFileSync(path.join(__dirname, 'invoice-sample.pdf'));
const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function hermesHeaders() {
  const traceId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const signature = crypto.createHmac('sha256', requiredEnv('HERMES_SERVICE_SECRET'))
    .update(`${traceId}\n${timestamp}`).digest('hex');
  return { 'Api-User': 'hermes_service', 'Api-Key': signature, 'X-Trace-Id': traceId, 'X-Timestamp': timestamp };
}

test.describe('SO-4237 invoice intake fee', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  let payout; let payoutContext; let org; let orgToken; let orgUuid;

  async function liveRate() {
    const response = await org.post('/v1/hermes-service/organisation/get-config',
      { headers: hermesHeaders(), data: { organisation_uuid: orgUuid } });
    expect(response.status()).toBe(200);
    const body = await response.json();
    return (body.result.config || body.result).fee_catalog[FEE_KEY].org_to_platform.fix_amount;
  }

  async function restoreConfig() {
    let last;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      last = await org.post('/v1/integration-test/organisation/restore-config',
        { headers: { Authorization: `Bearer ${orgToken}` }, data: { organisation_uuid: orgUuid } });
      if (last.status() === 200) return;
      await sleep(1000);
    }
    throw new Error(`restore-config ${last.status()}: ${await last.text()}`);
  }

  // Sets the rate, runs fn, always restores and checks the live rate is back to the file value.
  async function withRate(rate, fn) {
    const fileConfig = (await (await org.post('/v1/integration-test/organisation/get-file-config',
      { data: { organisation_uuid: orgUuid } })).json()).result.config;
    const fileRate = fileConfig.fee_catalog[FEE_KEY].org_to_platform.fix_amount;
    fileConfig.fee_catalog[FEE_KEY].org_to_platform.fix_amount = rate;
    try {
      const update = await org.post('/v1/integration-test/organisation/update-config', {
        headers: { Authorization: `Bearer ${orgToken}` },
        data: { organisation_uuid: orgUuid, organisation_config: JSON.stringify(fileConfig) },
      });
      expect(update.status(), await update.text()).toBe(200);
      await expect.poll(liveRate, { timeout: 15_000 }).toBe(rate);
      return await fn();
    } finally {
      await restoreConfig();
      await expect.poll(liveRate, { timeout: 15_000 }).toBe(fileRate);
    }
  }

  async function upload(name) {
    const response = await payout.post('/v1/payout-platform/invoice-inbox/upload', {
      multipart: { file: { name, mimeType: 'application/pdf', buffer: PDF } },
    });
    const body = await response.json();
    expect(response.status(), JSON.stringify(body)).toBe(200);
    return body.result.document.invoice_inbox_uuid;
  }

  // All invoice_intake_fee transactions of every SOLmate tenant account that reference this document.
  async function feesFor(documentUuid) {
    const tenants = (await (await org.get('/v1/organisation/account/tenant-list',
      { headers: { Authorization: `Bearer ${orgToken}` } })).json()).result.account_list;
    const found = [];
    for (const account of tenants) {
      const list = (await (await org.get('/v1/organisation/account/transaction-list', {
        headers: { Authorization: `Bearer ${orgToken}` },
        params: { account_uuid: account.account_uuid, limit: 50, offset: 0 },
      })).json()).result.list || [];
      found.push(...list.filter((t) => t.ref_operation_uuid === documentUuid));
    }
    return found;
  }

  async function tenantBalance(accountUuid) {
    const tenants = (await (await org.get('/v1/organisation/account/tenant-list',
      { headers: { Authorization: `Bearer ${orgToken}` } })).json()).result.account_list;
    return tenants.find((a) => a.account_uuid === accountUuid).balance;
  }

  test.beforeAll(async () => {
    orgUuid = requiredEnv('SOLMATE_ORGANISATION_UUID');
    org = await playwrightRequest.newContext({ baseURL: requiredEnv('ORG_API_BASE_URL') });
    const login = await org.post('/v1/auth/login',
      { data: { login: requiredEnv('ORG_API_LOGIN'), password: requiredEnv('ORG_API_PASSWORD') } });
    expect(login.status()).toBe(200);
    orgToken = (await login.json()).result.access_token;
    await restoreConfig();

    payoutContext = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    payout = new PayoutApiClient(payoutContext);
    await payout.loginWithOtp({
      email: requiredEnv('PLATFORM_USER_EMAIL'),
      password: requiredEnv('PLATFORM_USER_PASSWORD'),
      otpCode: testOtp(),
    });
  });

  test.afterAll(async () => {
    if (org) { await restoreConfig(); await org.dispose(); }
    if (payoutContext) await payoutContext.dispose();
  });

  let charged; // { documentUuid, fee }

  test('TC1 upload under a non-zero rate: exactly one invoice_intake_fee from the tenant account', async () => {
    const documentUuid = await withRate(TEST_RATE, () => upload(`qa-so4237-${Date.now()}.pdf`));
    await expect.poll(async () => (await feesFor(documentUuid)).length, { timeout: 30_000 }).toBe(1);
    const [fee] = await feesFor(documentUuid);
    expect(fee).toMatchObject({
      transaction_type: 'invoice_intake_fee', effect_type: 'debit', service_type: 'internal',
      sub_type: 'customer_fee', ref_operation_type: 'invoice_inbox', amount: TEST_RATE,
    });
    charged = { documentUuid, fee };
    // Parsing and its retries do not charge again.
    await sleep(20_000);
    expect(await feesFor(documentUuid)).toHaveLength(1);
  });

  test('TC2 the same file uploaded again is a new document with its own fee', async () => {
    const name = `qa-so4237-dup-${Date.now()}.pdf`;
    const [first, second] = await withRate(TEST_RATE, async () => [await upload(name), await upload(name)]);
    expect(second).not.toBe(first);
    await expect.poll(async () => (await feesFor(first)).length + (await feesFor(second)).length,
      { timeout: 30_000 }).toBe(2);
  });

  test('TC4 archiving the document returns nothing', async () => {
    expect(charged, 'TC1 charged a document').toBeTruthy();
    const before = await tenantBalance(charged.fee.account_uuid);
    const archive = await payout.post('/v1/payout-platform/invoice-inbox/archive',
      { data: { invoice_inbox_uuid: charged.documentUuid } });
    expect(archive.status(), await archive.text()).toBe(200);
    await sleep(5_000);
    expect(await tenantBalance(charged.fee.account_uuid)).toBe(before);
    const fees = await feesFor(charged.documentUuid);
    expect(fees).toHaveLength(1);
    expect(fees.filter((t) => t.effect_type === 'credit')).toEqual([]);
  });

  test('TC5 upload at the zero file rate: no transaction', async () => {
    expect(await liveRate()).toBe('0');
    const documentUuid = await upload(`qa-so4237-zero-${Date.now()}.pdf`);
    await sleep(15_000);
    expect(await feesFor(documentUuid)).toEqual([]);
  });
});
