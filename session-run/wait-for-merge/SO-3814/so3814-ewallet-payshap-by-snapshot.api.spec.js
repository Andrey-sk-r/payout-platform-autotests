// WAIT FOR MERGE: SO-3814 — eWallet and PayShap lines are paid by the payment snapshot of the approve, not by the
// catalogue, and a line with a rejected destination is refused. The code is in the epic branch SO-2705.
const { createHash } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { openHermesOperations } = require('../../src/api/hermes-operation-reader');
const { resolveOtp } = require('../../src/config/otp');

const enabled = process.env.RUN_SO3814 === 'true' && process.env.ALLOW_MUTATING_BATCH_TESTS === 'true';
const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const STAMP = Date.now().toString().slice(-7);
const REASON = 'SO-3814 autotest';
const digits = (value) => String(value ?? '').replace(/\D/g, '');
const cents = (value) => Math.round(Number(value) * 100);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const sast = (ms) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
let serial = 0;
const next = () => `${STAMP.slice(-2)}${String(serial += 1).padStart(2, '0')}`;
const RAILS = {
  'e-wallet': { field: 'phone_number', type: 'phone_withdraw', recipient: 'phone_number', details: () => `2780000${next()}` },
  payshap: { field: 'payshap_id', type: 'payshapid', recipient: 'shapid', details: () => `+27-82000${next()}` },
};

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);
function findDeep(node, match) {
  if (!node || typeof node !== 'object') return undefined;
  if (match(node)) return node;
  for (const value of Object.values(node)) {
    const found = findDeep(value, match);
    if (found) return found;
  }
  return undefined;
}
// The key of the operation: line uuid + digest of the frozen payment (PaymentSnapshot.PaymentDataFingerprint)
function operationKey(line, person) {
  const { credentials: c, beneficiary_name: name, amount, fee_amount: fee } = line.payment_snapshot;
  const credentials = [c.rail, c.bank_account_number, c.bank_branch_code, c.bank_identifier, c.phone_number, c.payshap_id,
    c.solmate_recipient_id].map((value) => value || '').join(',');
  const data = [person.uuid, person.destination, name, credentials, cents(amount), cents(fee), ''].join('|');
  return `${line.line_uuid}:${createHash('sha256').update(data).digest('hex').slice(0, 16)}`;
}

// Pays two lines of R10 + fee on a provider mock.
test('SO-3814: eWallet and PayShap are paid by the snapshot, a rejected destination is refused', async ({ playwright }) => {
  test.skip(!enabled, 'WAIT_FOR_MERGE_TO_REGRESS_SO-3814: the epic SO-2705 is not in master yet (README.md)');
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  const useHermes = process.env.SO2705_READ_HERMES_OPS === 'true';
  const orgApi = useHermes ? null : await playwright.request.newContext({ baseURL: requiredEnv('ORG_API_BASE_URL') });
  let hermes, orgToken;
  const send = async (path, data) => {
    const response = await api.post(path, { data });
    const body = await response.json();
    expect(response.status(), `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  const batchOf = async (uuid) => (await api.getBatchByUuid(uuid, { include_items: true })).result.batch;
  const linesOf = async (uuid) => Object.fromEntries((await batchOf(uuid)).line_items.map((line) => [line.reference, line]));

  // Reuse a verified, organisation-scoped test session from the runner.

  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;

  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: emailOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await send(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;
  if (!useHermes) {
    const login = await (await orgApi.post('/v1/auth/login', { data: { login: requiredEnv('ORG_API_LOGIN'), password: requiredEnv('ORG_API_PASSWORD') } })).json();
    orgToken = login.result?.access_token || login.result?.token;
    expect(orgToken, 'Org API token').toBeTruthy();
  }

  const people = {};
  const decide = async (person, status) => {
    const { destinations } = (await api.getBeneficiaryDetails(person.uuid)).result.beneficiary.beneficiary;
    await send(`${B}/destination-change-status`, {
      destination_uuid: person.destination, status, updated_at: destinations[0].updated_at,
      ...(status === 'rejected' ? { reason: REASON } : {}),
    });
  };
  let batch;
  try {
    const schedule = sast(Date.now() + 20 * 60_000);
    batch = (await send(`${P}/batch/create`, {
      name: `qa-SO-3814-${STAMP}`, client_batch_reference: 'qa-SO-3814', scheduled_at_sast: schedule,
    })).batch.batch_uuid;
    for (const [rail, { field, details }] of Object.entries(RAILS)) {
      for (const action of ['edit', 'reject']) {
        const reference = `${rail} ${action}`;
        const name = `qa-SO-3814-${rail}-${action}-${STAMP}`;
        const { beneficiary } = await send(`${B}/create`, { display_name: name, creator_comment: REASON });
        const person = { rail, action, name, uuid: beneficiary.beneficiary_uuid, value: details() };
        people[reference] = person;
        person.destination = (await send(`${B}/create-destination`, {
          beneficiary_uuid: person.uuid, rail, [field]: person.value,
        })).destination.destination_uuid;
        await decide(person, 'approved');
        await send(`${P}/batch/draft-line/add`, {
          batch_uuid: batch, destination_uuid: person.destination, reference, amount: '10.00',
        });
      }
    }
    await send(`${P}/batch/status/submit`, { batch_uuid: batch, force_submit: false });
    // Never approve without a launch date: such a batch is paid at once
    expect((await batchOf(batch)).scheduled_at_sast).toBe(schedule);
    expect((await api.requestBatchApprovalOtp({ batch_uuid: batch })).ok(), 'request approval codes').toBe(true);
    const approve = await api.approveBatch({
      batch_uuid: batch, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: emailOtp(),
    });
    expect((await approve.json()).result.approve_status).toBe('success');
    const frozen = await linesOf(batch);

    await sleep(1_100); // the version of a destination has second precision
    for (const person of Object.values(people)) {
      const { field, details } = RAILS[person.rail];
      if (person.action === 'reject') await decide(person, 'rejected');
      else {
        await send(`${B}/update-destination`, { destination_uuid: person.destination, rail: person.rail, [field]: details() });
        await decide(person, 'approved');
        await send(`${B}/update`, { beneficiary_uuid: person.uuid, display_name: `${person.name}-new`, creator_comment: REASON });
      }
    }
    expect((await batchOf(batch)).status, 'the catalogue changed before the launch').toBe('approved');

    await expect.poll(async () => (await batchOf(batch)).status, { timeout: 30 * 60_000, intervals: [15_000] })
      .toBe('completed_partial_failure');
    const lines = await linesOf(batch);
    for (const [reference, person] of Object.entries(people)) {
      const line = lines[reference];
      const { field, type, recipient } = RAILS[person.rail];
      expect(line.payment_snapshot, `${reference}: snapshot`).toEqual(frozen[reference].payment_snapshot);
      expect(digits(line.payment_snapshot.credentials[field]), reference).toBe(digits(person.value));
      if (person.action === 'reject') {
        expect(line, reference).toMatchObject({ status: 'failed' });
        expect(line.operation_uuid, `${reference}: no payment`).toBeFalsy();
        expect(line.error_message, reference).toContain('Destination is not available for execution');
        continue;
      }
      expect(['send', 'success'], reference).toContain(line.status);
      expect(digits(line.destination[field]), `${reference}: the catalogue differs`).not.toBe(digits(person.value));
      if (useHermes) {
        // Independent, exact operation row in the backend admin grid. Only SA international/local prefix conversion is allowed.
        hermes ||= await openHermesOperations();
        const row = await hermes.get(type, line.operation_uuid);
        expect(row.UUID, reference).toBe(line.operation_uuid);
        expect(row[type === 'phone_withdraw' ? 'External_Uniq_Id' : 'External ID'], reference).toBe(operationKey(line, person));
        const saPhone = value => digits(String(value).split('@')[0]).replace(/^27(?=\d{9}$)/,'0');
        expect(saPhone(row[type === 'phone_withdraw' ? 'Send to phone' : 'ShapID']), reference).toBe(saPhone(person.value));
        expect(cents(row[type === 'phone_withdraw' ? 'Send_Amount' : 'Amount']), reference).toBe(1000);
        expect(row.Status, reference).toBe('done_success');
        if (person.rail === 'payshap') expect(row['Recipient Name'], reference).toBe(person.name);
        continue;
      }
      const response = await orgApi.get('/v1/organisation/service-operation/get-full-data-by-external-uniq-id', {
        headers: { Authorization: `Bearer ${orgToken}` },
        params: { external_uniq_id: operationKey(line, person), service_operation_type: type },
      });
      expect(response.status(), `${reference}: operation by its key`).toBe(200);
      const operation = findDeep((await response.json()).result, (node) => Object.hasOwn(node, recipient));
      expect(digits(operation[recipient]), `${reference}: paid to`).toBe(digits(person.value));
      expect(cents(operation.send_amount), `${reference}: amount`).toBe(1000);
      // The view of an eWallet operation carries no name
      if (person.rail === 'payshap') expect(operation.recipient_name, reference).toBe(person.name);
    }
  } finally {
    if (batch) {
      const { status } = await batchOf(batch);
      if (status === 'approved') await api.post(`${P}/batch/status/scheduled-cancel`, { data: { batch_uuid: batch, reason: REASON } });
      if (!status.startsWith('completed')) await api.post(`${P}/batch/status/cancel`, { data: { batch_uuid: batch, reason: REASON } });
    }
    // A beneficiary with a paid line cannot be archived and stays
    for (const { uuid, destination } of Object.values(people)) {
      await api.post(`${B}/destination/delete-destination`, { data: { destination_uuid: destination, reason: REASON } });
      await api.post(`${B}/archive`, { data: { beneficiary_uuid: uuid } });
    }
    await hermes?.close();
    await orgApi?.dispose();
  }
});
