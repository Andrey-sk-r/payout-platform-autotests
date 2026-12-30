// WAIT FOR MERGE: SO-3993 — lines of one destination in one batch all reach Payaccsys, one per provider
// packet. Grobank is not served by Nedbank RTC, so its EFT goes to Payaccsys with the default config.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { openHermesOperations } = require('../../src/api/hermes-operation-reader');
const { resolveOtp } = require('../../src/config/otp');

const enabled = process.env.RUN_SO3993 === 'true' && process.env.ALLOW_MUTATING_BATCH_TESTS === 'true';
const P = '/v1/payout-platform';
const STAMP = Date.now().toString().slice(-7);
const AMOUNTS = { L1: '1.21', L2: '2.32', L3: '1.21' };
const cents = (value) => Math.round(Number(value) * 100);

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);
function findDeep(value, key) {
  if (!value || typeof value !== 'object') return null;
  if (Object.hasOwn(value, key)) return value;
  for (const child of Object.values(value)) {
    const found = findDeep(child, key);
    if (found) return found;
  }
  return null;
}

test('SO-3993: three lines of one destination are all paid over Payaccsys', async ({ playwright }) => {
  test.skip(!enabled, 'WAIT_FOR_MERGE_TO_REGRESS_SO-3993: approves a real test batch, the epic SO-2705 is not in master (README.md)');
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  const useHermes = process.env.SO2705_READ_HERMES_OPS === 'true';
  const orgApi = useHermes ? null : await playwright.request.newContext({ baseURL: requiredEnv('ORG_API_BASE_URL') });
  let hermes, orgToken;
  const ok = async (path, data) => {
    const response = await api.post(`${P}${path}`, { data });
    const body = await response.json();
    expect(response.status(), `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  const batchOf = async (uuid) => (await api.getBatchByUuid(uuid, { include_items: true })).result.batch;
  const balanceOf = async () => Number((await api.getDashboard()).result.dashboard.tenant_account.available_balance);

  // Reuse a verified, organisation-scoped test session from the runner.

  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;

  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok('/auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;
  if (!useHermes) {
    const login = await (await orgApi.post('/v1/auth/login', { data: { login: requiredEnv('ORG_API_LOGIN'), password: requiredEnv('ORG_API_PASSWORD') } })).json();
    orgToken = login.result?.access_token || login.result?.token;
    expect(orgToken, 'Org API token').toBeTruthy();
  }

  const { beneficiary } = await ok('/beneficiary/create', { display_name: `qa-SO-3993-${STAMP}`, creator_comment: 'SO-3993' });
  const { destination } = await ok('/beneficiary/create-destination', {
    beneficiary_uuid: beneficiary.beneficiary_uuid,
    rail: 'eft', bank_identifier: 'grobank', bank_branch_code: '410105', bank_account_number: `4${STAMP}`,
  });
  const live = (await api.getBeneficiaryDetails(beneficiary.beneficiary_uuid)).result.beneficiary.beneficiary.destinations[0];
  await ok('/beneficiary/destination-change-status', {
    destination_uuid: destination.destination_uuid, status: 'approved', updated_at: live.updated_at,
  });

  const batch = (await ok('/batch/create', {
    name: `qa-SO-3993-${STAMP}`, client_batch_reference: `qa-SO-3993-${STAMP}`,
  })).batch.batch_uuid;
  for (const [reference, amount] of Object.entries(AMOUNTS)) {
    await ok('/batch/draft-line/add', { batch_uuid: batch, destination_uuid: destination.destination_uuid, reference, amount });
  }
  expect((await ok('/batch/status/submit', { batch_uuid: batch, force_submit: false })).submit_status).toBe('success');

  const before = await balanceOf();
  expect((await api.requestBatchApprovalOtp({ batch_uuid: batch })).ok(), 'request approval codes').toBe(true);
  const approve = await api.approveBatch({
    batch_uuid: batch, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: testOtp(),
  });
  expect((await approve.json()).result.approve_status).toBe('success');

  await expect.poll(async () => (await batchOf(batch)).line_items.map((l) => l.status), {
    timeout: 25 * 60_000, intervals: [20_000],
  }).toEqual(['success', 'success', 'success']);

  const { line_items: lines } = await batchOf(batch);
  expect(new Set(lines.map((l) => l.operation_uuid)).size, 'each line has its own operation').toBe(3);
  const externalIds = new Set(), providerIds = new Set();
  try {
  for (const line of lines) {
    expect(cents(line.amount)).toBe(cents(AMOUNTS[line.reference]));
    if (useHermes) {
      hermes ||= await openHermesOperations();
      const row = await hermes.get('eft_withdraw', line.operation_uuid);
      expect(line.payment_snapshot.rail, 'ordered rail').toBe('eft');
      // Hermes RTC column shows the route, including EFT→RTC on upgraded EFT; ordinary EFT is blank.
      expect(row.RTC, 'no RTC requested or executed in Hermes').toBe('');
      expect(row.Provider, 'actual provider').toBe('Payaccsys');
      expect(row.Status).toBe('done_success');
      expect(row['Provider Status']).toBe('completed');
      expect(row['Bank Code']).toBe('grobank');
      expect(row['Beneficiary Account']).toBe('4'+STAMP);
      expect(cents(row.Amount)).toBe(cents(AMOUNTS[line.reference]));
      expect(cents(row['System Fee'])).toBe(cents(line.fee_amount));
      expect(row['External ID']).toMatch(new RegExp('^'+line.line_uuid+':'));
      expect(row['Provider Op ID']).toBeTruthy();
      externalIds.add(row['External ID']); providerIds.add(row['Provider Op ID']);
      continue;
    }
    const response = await orgApi.get('/v1/organisation/service-operation/get-full-data-by-uuid', {
      headers: { Authorization: `Bearer ${orgToken}` },
      params: { operation_uuid: line.operation_uuid, service_operation_type: 'eft_withdraw' },
    });
    expect(response.status(), `Org API operation of ${line.reference}`).toBe(200);
    expect(findDeep((await response.json()).result, 'executed_is_rtc')).toMatchObject({
      is_rtc: false, executed_is_rtc: false, status: 'done_success',
    });
  }
  if (useHermes) { expect(externalIds.size).toBe(3); expect(providerIds.size).toBe(3); }
  } finally { await hermes?.close(); await orgApi?.dispose(); }
  const spent = lines.reduce((sum, l) => sum + cents(l.amount) + cents(l.fee_amount), 0);
  expect(cents(before) - cents(await balanceOf()), 'each line is debited once').toBe(spent);
});
