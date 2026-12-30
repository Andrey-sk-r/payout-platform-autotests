// WAIT_FOR_MERGE_TO_REGRESS_SO-3816
// SO-3816: the fee of a line follows the rail the customer chose. The code lives in the epic branch SO-2705. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3816 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3816: the epic SO-2705 is not in master yet (README.md)');

const PREFIX = '/v1/payout-platform/';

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

const cents = (amount) => Math.round(Number(amount) * 100);

test('SO-3816: fee follows the chosen rail from draft to resubmit', async ({ playwright }) => {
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
    return { http: response.status(), body: await response.json() };
  };
  const post = async (route, data) => {
    const { http, body } = await call(route, data);
    expect(http, `${route}: ${body.error?.code}`).toBe(200);
    return body.result;
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await post('auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const recipients = {};
  let batchUuid;
  let sequence = 0;
  const details = (rail) => {
    sequence += 1;
    return { rail, bank_identifier: 'fnb', bank_account_number: `62${stamp.slice(-7)}${String(sequence).padStart(2, '0')}` };
  };
  const approveDestination = async (key) => {
    const { beneficiary, destination } = recipients[key];
    const response = await api.get(`${PREFIX}beneficiary/get-details`, { params: { beneficiary_uuid: beneficiary } });
    const { updated_at } = findDeep(await response.json(), 'destinations').find((item) => item.destination_uuid === destination);
    await post('beneficiary/destination-change-status', { destination_uuid: destination, status: 'approved', updated_at, reason: 'SO-3816' });
  };
  const batchNow = async () => (await api.getBatchByUuid(batchUuid, { include_items: true })).result.batch;

  // Rail and fee of every line, in the line and in its snapshot; the batch fee is the sum of the lines.
  const expectFees = async (label, expected, withSnapshot = true) => {
    const batch = await batchNow();
    const items = batch.line_items?.length ? batch.line_items : batch.draft_line_items;
    const actual = Object.fromEntries(items.map((line) => [line.internal_reference, withSnapshot
      ? [line.payment_snapshot.rail, cents(line.payment_snapshot.fee_amount), cents(line.fee_amount)]
      : [cents(line.fee_amount)]]));
    expect.soft(actual, label).toEqual(Object.fromEntries(Object.entries(expected)
      .map(([key, rail]) => [key, withSnapshot ? [rail, fees[rail], fees[rail]] : [fees[rail]]])));
    expect.soft(cents(batch.total_fee_amount), `${label}: batch fee`)
      .toBe(Object.values(expected).reduce((sum, rail) => sum + fees[rail], 0));
  };
  const fees = {};

  try {
    for (const [key, rail, approved] of [['E', 'eft', true], ['R', 'rtc', true], ['E2R', 'eft', false]]) {
      const beneficiary = findDeep(await post('beneficiary/create', {
        display_name: `qa-SO-3816-${key}-${stamp}`, creator_comment: 'SO-3816',
      }), 'beneficiary_uuid');
      recipients[key] = { beneficiary };
      recipients[key].destination = findDeep(await post('beneficiary/create-destination', {
        beneficiary_uuid: beneficiary, ...details(rail),
      }), 'destination_uuid');
      if (approved) await approveDestination(key);
    }
    const name = `qa-SO-3816-${stamp}`;
    batchUuid = findDeep(await post('batch/create', {
      name, client_batch_reference: name,
      scheduled_at_sast: `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`,
    }), 'batch_uuid');
    for (const key of Object.keys(recipients)) {
      await post('batch/draft-line/add', {
        batch_uuid: batchUuid, destination_uuid: recipients[key].destination, amount: '1.00', reference: key, internal_reference: key,
      });
    }
    for (const line of (await batchNow()).draft_line_items) {
      if (line.internal_reference === 'E') fees.eft = cents(line.fee_amount);
      if (line.internal_reference === 'R') fees.rtc = cents(line.fee_amount);
    }
    expect(fees.eft, 'equal EFT and RTC tariffs prove nothing').not.toBe(fees.rtc);

    const chosen = { E: 'eft', R: 'rtc', E2R: 'eft' };
    await expectFees('draft', chosen, false);
    await post('batch/status/submit', { batch_uuid: batchUuid, force_submit: true });
    await expectFees('submitted', chosen);

    // The rail of a destination nobody approved yet moves in the catalogue: the submitted line keeps its rail and fee.
    await post('beneficiary/update-destination', { destination_uuid: recipients.E2R.destination, ...details('rtc') });
    await expectFees('rail changed, pending', chosen);
    await approveDestination('E2R');
    await expectFees('rail changed, approved', chosen);

    // Resubmit puts the new rail forward, and the fee moves together with it.
    await post('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3816' });
    await post('batch/status/submit', { batch_uuid: batchUuid, force_submit: true });
    await expectFees('resubmitted', { ...chosen, E2R: 'rtc' });
  } finally {
    if (batchUuid) {
      await call('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3816 cleanup' });
      const batch = await batchNow();
      for (const line of batch.line_items || []) {
        await call('batch/line/delete', { batch_uuid: batchUuid, line_uuid: line.line_uuid, reason: 'SO-3816 cleanup' });
      }
      await call('batch/status/mark-deleted', { batch_uuid: batchUuid });
    }
    for (const { beneficiary, destination } of Object.values(recipients)) {
      if (destination) await call('beneficiary/destination/delete-destination', { destination_uuid: destination, reason: 'SO-3816 cleanup' });
      await call('beneficiary/archive', { beneficiary_uuid: beneficiary, is_archived: true });
    }
    await context.dispose();
  }
});
