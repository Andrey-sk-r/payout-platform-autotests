// WAIT_FOR_MERGE_TO_REGRESS_SO-3831
// SO-3831: a refused batch/line/update writes nothing - line, one-time recipient, snapshot, totals, history.
// The code lives in the epic branch SO-2705. Nothing is approved here. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3831 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3831: the epic SO-2705 is not in master yet (README.md)');

const PREFIX = '/v1/payout-platform/';
const UNKNOWN = '00000000-0000-4000-8000-000000003831';

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

function findDeep(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  if (value[key]) return value[key];
  for (const child of Object.values(value)) {
    const found = findDeep(child, key);
    if (found) return found;
  }
  return undefined;
}

test('SO-3831: a refused line edit writes nothing', async ({ playwright }) => {
  test.setTimeout(180_000);
  const context = await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
  // Asked without a token, before the login: a stand without the epic has no refresh-snapshot route.
  const probe = await (await context.post(`${PREFIX}batch/line/refresh-snapshot`, { data: {} })).json();
  test.skip(probe.error?.sub_code === 'route_not_found', 'the epic SO-2705 is not deployed on this stand');

  const api = new PayoutApiClient(context);
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const call = async (route, data) => {
    const response = await api.post(`${PREFIX}${route}`, { data });
    const body = await response.json();
    return { http: response.status(), code: body.error?.code, result: body.result };
  };
  const post = async (route, data) => {
    const answer = await call(route, data);
    expect(answer.http, `${route}: ${answer.code}`).toBe(200);
    return answer.result;
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await post('auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const account = (suffix) => `62${stamp.slice(-7)}${suffix}`;
  const oneTime = (name, bankAccount, bank = 'fnb') => ({
    is_one_time: true,
    beneficiary: { display_name: name },
    destination: { rail: 'eft', bank_identifier: bank, bank_account_number: bankAccount },
  });
  let beneficiary;
  let destination;
  let batchUuid;

  const batch = async () => (await api.getBatchByUuid(batchUuid, { include_items: true })).result.batch;
  const history = async () => {
    const response = await api.get(`${PREFIX}batch/audit-log/get-history`, { params: { batch_uuid: batchUuid, limit: 100 } });
    return (await response.json()).result.audit_log;
  };
  const state = async () => ({ batch: await batch(), records: (await history()).length });
  const refused = async (label, code, data) => {
    const before = await state();
    const answer = await call('batch/line/update', data);
    expect.soft([answer.http, answer.code], label).toEqual([400, code]);
    expect.soft(await state(), `${label}: nothing written`).toEqual(before);
  };

  try {
    beneficiary = findDeep(await post('beneficiary/create', {
      display_name: `qa-SO-3831-A-${stamp}`, creator_comment: 'SO-3831',
    }), 'beneficiary_uuid');
    destination = findDeep(await post('beneficiary/create-destination', {
      beneficiary_uuid: beneficiary, rail: 'eft', bank_identifier: 'fnb', bank_account_number: account('01'),
    }), 'destination_uuid');
    const details = await (await api.get(`${PREFIX}beneficiary/get-details`, { params: { beneficiary_uuid: beneficiary } })).json();
    await post('beneficiary/destination-change-status', {
      destination_uuid: destination, status: 'approved', updated_at: findDeep(details, 'destinations')[0].updated_at, reason: 'SO-3831',
    });

    const name = `qa-SO-3831-${stamp}`;
    batchUuid = findDeep(await post('batch/create', {
      name, client_batch_reference: name,
      scheduled_at_sast: `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`,
    }), 'batch_uuid');
    await post('batch/draft-line/add', {
      batch_uuid: batchUuid, destination_uuid: destination, amount: '1.00', reference: 'A', internal_reference: 'A',
    });
    await post('batch/draft-line/add', {
      batch_uuid: batchUuid, amount: '2.00', reference: 'OT', internal_reference: 'OT',
      beneficiary: oneTime(`qa-SO-3831-OT-${stamp}`, account('02')),
    });
    await post('batch/status/submit', { batch_uuid: batchUuid, force_submit: true });

    const lineUuid = async (ref) => (await batch()).line_items.find((line) => line.internal_reference === ref).line_uuid;
    const regular = { line_uuid: await lineUuid('A'), amount: '7', reference: 'A', internal_reference: 'A' };
    const single = { line_uuid: await lineUuid('OT'), amount: '7', reference: 'OT', internal_reference: 'OT' };
    const changed = oneTime(`qa-SO-3831-CHANGED-${stamp}`, account('09'));
    const onlyName = { is_one_time: true, beneficiary: { display_name: `qa-SO-3831-CHANGED-${stamp}` } };

    // The recipient's new data comes with a refused amount: none of it may stay.
    await refused('amount over the EFT limit', 'invalid_value', { ...single, amount: '5000001', one_time_beneficiary: changed });
    await refused('new name, amount over the limit', 'invalid_value', { ...single, amount: '5000001', one_time_beneficiary: onlyName });
    await refused('zero amount', 'invalid_value', { ...single, amount: '0', one_time_beneficiary: changed });
    await refused('unknown bank', 'invalid_value', {
      ...single, one_time_beneficiary: oneTime(`qa-SO-3831-CHANGED-${stamp}`, account('09'), 'nobank'),
    });
    await refused('new data and another destination', 'invalid_value', {
      ...single, destination_uuid: destination, one_time_beneficiary: changed,
    });
    await refused('one-time data on a regular line', 'not_allowed', { ...regular, one_time_beneficiary: changed });
    await refused('employee card on a regular line', 'not_allowed', { ...regular, customer_uuid: UNKNOWN });
    await refused('unknown destination', 'not_found', { ...regular, destination_uuid: UNKNOWN });
    await refused('unknown line', 'not_found', { ...regular, line_uuid: UNKNOWN, destination_uuid: destination });

    // Control: the same comparison does see an accepted edit.
    const before = await state();
    await post('batch/line/update', { ...single, amount: '3', one_time_beneficiary: oneTime(`qa-SO-3831-OT2-${stamp}`, account('03')) });
    const after = await state();
    expect(after.records).toBe(before.records + 1);
    expect(Number(after.batch.total_amount)).toBe(4);
    const edited = after.batch.line_items.find((line) => line.internal_reference === 'OT');
    expect([edited.destination.beneficiary.display_name, edited.destination.bank_account_number])
      .toEqual([`qa-SO-3831-OT2-${stamp}`, account('03')]);

    await post('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3831' });
    await refused('returned batch, unmarked regular line', 'not_allowed', { ...regular, destination_uuid: destination });
    await refused('returned batch, unmarked one-time line', 'not_allowed', { ...single, one_time_beneficiary: onlyName });
  } finally {
    if (batchUuid) {
      await call('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3831 cleanup' });
      // Lines go first: a recipient of a deleted batch cannot be archived (SO-5523).
      for (const line of (await batch()).line_items || []) {
        await call('batch/line/delete', { batch_uuid: batchUuid, line_uuid: line.line_uuid, reason: 'SO-3831 cleanup' });
      }
      await call('batch/status/mark-deleted', { batch_uuid: batchUuid });
    }
    if (destination) await call('beneficiary/destination/delete-destination', { destination_uuid: destination, reason: 'SO-3831 cleanup' });
    if (beneficiary) await call('beneficiary/archive', { beneficiary_uuid: beneficiary, is_archived: true });
    await context.dispose();
  }
});
