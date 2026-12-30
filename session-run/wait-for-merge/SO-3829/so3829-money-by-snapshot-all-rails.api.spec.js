// WAIT_FOR_MERGE_TO_REGRESS_SO-3829
// SO-3829: on every rail an approved line costs its amount plus the tariff of the chosen rail, and a line whose
// destination was rejected after the approve costs nothing. The code is in the epic branch SO-2705. See README.md.
const { createHmac, randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const P = '/v1/payout-platform/';
const REASON = 'SO-3829 autotest';
const STAMP = Date.now().toString().slice(-7);
const cents = (value) => Math.round(Number(value) * 100);
const sast = (ms) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
let serial = 10;
const next = () => `${STAMP.slice(-2)}${serial += 1}`;
const bank = () => ({ bank_identifier: 'fnb', bank_account_number: `62${STAMP.slice(0, 5)}${next()}` });
const RAILS = {
  eft: { tariff: 'eft_withdraw', amount: '1.01', details: bank },
  rtc: { tariff: 'eft_rtc_withdraw', amount: '1.02', details: bank },
  payshap: { tariff: 'payshap_id', amount: '1.03', details: () => ({ payshap_id: `+27-82000${next()}` }) },
  'e-wallet': { tariff: 'phone_withdraw', amount: '10.00', details: () => ({ phone_number: `2780000${next()}` }) },
};

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// The Hermes service signs trace id + timestamp instead of sending the secret
function hermesHeaders() {
  const trace = randomUUID();
  const time = new Date().toISOString();
  const key = createHmac('sha256', requiredEnv('HERMES_SERVICE_SECRET')).update(`${trace}\n${time}`).digest('hex');
  return { 'Api-User': 'hermes_service', 'Api-Key': key, 'X-Trace-Id': trace, 'X-Timestamp': time };
}

test.skip(process.env.RUN_SO3829 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3829: the epic SO-2705 is not in master yet (README.md)');

test('SO-3829: the money of a batch on four rails', async ({ playwright }) => {
  const context = await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
  // Asked without a token, before the login: a stand without the epic has no refresh-snapshot route
  const probe = await (await context.post(`${P}batch/line/refresh-snapshot`, { data: {} })).json();
  test.skip(probe.error?.sub_code === 'route_not_found', 'The SO-2705 epic is not deployed on this stand');

  const api = new PayoutApiClient(context);
  // Reuse a verified, organisation-scoped test session from the runner.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: emailOtp(),
  });
  const result = async (response, label) => {
    const body = await response.json();
    expect(response.status(), `${label}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  const send = async (path, data) => result(await api.post(`${P}${path}`, { data }), path);
  const read = async (path, params) => result(await api.get(`${P}${path}`, { params }), path);
  const organisation = requiredEnv('SOLMATE_ORGANISATION_UUID');
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await send('auth/switch-organisation', { organisation_uuid: organisation })).access_token;

  // The expected fee comes from the tariffs of the organisation: the execution rewrites the fee of the line
  // Hermes Show Config is an authenticated read-only view of the same get-config endpoint.
  // The runner may pass just the four verified numeric rates with their exact organisation and source.
  let rates;
  if (process.env.SO3829_TARIFFS_JSON) {
    const proof = JSON.parse(process.env.SO3829_TARIFFS_JSON);
    expect(proof.organisation_uuid, 'tariff evidence scope').toBe(organisation);
    expect(proof.source, 'independent tariff source').toBe('Hermes Show Config');
    expect(Date.now() - Date.parse(proof.checked_at), 'tariff evidence is recent').toBeLessThan(30 * 60_000);
    rates = proof.rates;
  } else {
    const { config } = await result(await context.post('/v1/hermes-service/organisation/get-config', {
      headers: hermesHeaders(), data: { organisation_uuid: organisation },
    }), 'get-config');
    rates = Object.fromEntries(Object.values(RAILS).map(({tariff}) => [tariff, config.fee_catalog[tariff].org_to_platform.fix_amount]));
  }
  const fee = Object.fromEntries(Object.entries(RAILS).map(([rail, { tariff }]) => {
    expect(Number.isFinite(Number(rates[tariff])), 'configured fee ' + tariff).toBe(true);
    return [rail, cents(rates[tariff])];
  }));
  expect(fee.eft, 'equal EFT and RTC tariffs prove nothing').not.toBe(fee.rtc);

  let batch;
  const people = [];
  const batchNow = async () => (await read('batch/get-by-uuid', { batch_uuid: batch, include_items: true })).batch;
  const balance = async () => cents((await read('dashboard/get', {})).dashboard.tenant_account.balance);
  const decide = async (person, status) => {
    const { list } = await read('beneficiary/destination-list', { beneficiary_uuid: person.uuid, limit: 10, offset: 0 });
    const { updated_at } = list.find((item) => item.destination_uuid === person.destination);
    await send('beneficiary/destination-change-status', { destination_uuid: person.destination, status, updated_at, reason: REASON });
  };

  try {
    const launch = sast(Date.now() + 20 * 60_000);
    const name = `qa-SO-3829-${STAMP}`;
    batch = (await send('batch/create', { name, client_batch_reference: name, scheduled_at_sast: launch })).batch.batch_uuid;

    // A line without a destination that resolves is not accepted at all
    for (const destination of [{}, { destination_uuid: '' }, { destination_uuid: batch }]) {
      const refused = await api.post(`${P}batch/draft-line/add`, { data: { batch_uuid: batch, amount: '1.00', reference: 'none', ...destination } });
      expect((await refused.json()).error?.code, JSON.stringify(destination)).toBe('invalid_value');
    }

    for (const [rail, { amount, details }] of Object.entries(RAILS)) {
      for (const action of ['edit', 'reject']) {
        const person = { rail, action, reference: `${rail} ${action}` };
        people.push(person);
        person.uuid = (await send('beneficiary/create', {
          display_name: `qa-SO-3829-${rail}-${action}-${STAMP}`, creator_comment: REASON,
        })).beneficiary.beneficiary_uuid;
        person.destination = (await send('beneficiary/create-destination', {
          beneficiary_uuid: person.uuid, rail, ...details(),
        })).destination.destination_uuid;
        await decide(person, 'approved');
        await send('batch/draft-line/add', { batch_uuid: batch, destination_uuid: person.destination, amount, reference: person.reference });
      }
    }
    await send('batch/status/submit', { batch_uuid: batch, force_submit: false });
    // Never approve without a launch date: such a batch is paid at once
    expect((await batchNow()).scheduled_at_sast).toBe(launch);
    await api.requestBatchApprovalOtp({ batch_uuid: batch });
    const approve = await result(await api.approveBatch({
      batch_uuid: batch, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: emailOtp(),
    }), 'approve');
    expect(approve.approve_status).toBe('success');

    for (const person of people) {
      if (person.action === 'reject') await decide(person, 'rejected');
      else {
        await send('beneficiary/update-destination', { destination_uuid: person.destination, rail: person.rail, ...RAILS[person.rail].details() });
        await decide(person, 'approved');
      }
    }
    expect((await batchNow()).status, 'the catalogue changed before the launch').toBe('approved');
    const before = await balance();

    await expect.poll(async () => (await batchNow()).status, { timeout: 30 * 60_000, intervals: [15_000] })
      .toBe('completed_partial_failure');

    const lines = Object.fromEntries((await batchNow()).line_items.map((line) => [line.reference, line]));
    let debit = 0;
    for (const { rail, action, reference } of people) {
      const line = lines[reference];
      if (action === 'reject') {
        expect.soft(line.status, reference).toBe('failed');
        expect.soft(line.operation_uuid, `${reference}: no payment`).toBeFalsy();
        expect.soft(line.error_message, reference).toContain('Destination is not available for execution');
        continue;
      }
      debit += cents(RAILS[rail].amount) + fee[rail];
      expect.soft(['send', 'success'], reference).toContain(line.status);
      expect.soft(line.operation_uuid, `${reference}: paid`).toBeTruthy();
      expect.soft(line.catalog_diff.catalog_changed, `${reference}: the catalogue differs`).toBe(true);
      expect.soft(cents(line.fee_amount), `${reference}: tariff of the chosen rail`).toBe(fee[rail]);
    }
    // Holds only while nobody else pays from the same account
    expect(before - await balance(), 'debit of the account').toBe(debit);
  } finally {
    if (batch) {
      const { status } = await batchNow();
      if (status === 'approved') await api.post(`${P}batch/status/scheduled-cancel`, { data: { batch_uuid: batch, reason: REASON } });
      if (!status.startsWith('completed')) await api.post(`${P}batch/status/cancel`, { data: { batch_uuid: batch, reason: REASON } });
    }
    // A beneficiary with a paid line cannot be archived and stays
    for (const { uuid, destination } of people) {
      if (destination) await api.post(`${P}beneficiary/destination/delete-destination`, { data: { destination_uuid: destination, reason: REASON } });
      if (uuid) await api.post(`${P}beneficiary/archive`, { data: { beneficiary_uuid: uuid } });
    }
    await context.dispose();
  }
});
