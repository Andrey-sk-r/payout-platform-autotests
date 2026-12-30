// WAIT FOR MERGE: SO-3821 — payment details of a beneficiary are an editable template: any status but
// deleted can be edited, an approved one goes back to review, its rail is fixed, and a checker decides only
// on the version they reviewed. The code is in the epic branch SO-2705, not in master. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3821 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3821: the epic SO-2705 is not in master yet (README.md)');

const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const STAMP = Date.now().toString().slice(-7);
const STALE = 'destination_changed_since_review';

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// The version has second precision: an edit has to land in a later second than the review.
const nextSecond = () => new Promise((resolve) => { setTimeout(resolve, 1100); });

// One test with steps: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3821: destination is an editable template', async ({ playwright }) => {
  test.setTimeout(300_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const post = async (path, data) => {
    const response = await api.post(path, { data });
    return { status: response.status(), body: await response.json() };
  };
  const ok = async (path, data) => {
    const { status, body } = await post(path, data);
    expect(status, `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  const refused = async (path, data, error) => {
    const { status, body } = await post(path, data);
    expect.soft(status, `${path}: ${JSON.stringify(error)}`).toBe(400);
    expect.soft(body.error, path).toMatchObject(error);
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const beneficiaries = [];
  const batches = [];
  let accountNo = 0;
  const bank = (account, rail = 'eft') => ({
    rail, bank_identifier: 'fnb', bank_branch_code: '250655',
    bank_account_number: account || String(Number(`62${STAMP}00`) + accountNo++),
  });
  const wallet = () => ({ rail: 'e-wallet', phone_number: `276${STAMP}${String(accountNo++ % 10)}` });

  const read = async (uuid) => {
    const { beneficiary: full } = (await api.getBeneficiaryDetails(uuid)).result;
    return { ...full.beneficiary, can_be_archived: full.can_be_archived };
  };
  const add = async (uuid, details = bank()) => (
    await ok(`${B}/create-destination`, { beneficiary_uuid: uuid, ...details })).destination;
  const create = async (label, count = 1) => {
    const { beneficiary } = await ok(`${B}/create`, {
      display_name: `qa-SO-3821-${label}-${STAMP}`, creator_comment: 'SO-3821',
    });
    beneficiaries.push(beneficiary.beneficiary_uuid);
    for (let i = 0; i < count; i += 1) await add(beneficiary.beneficiary_uuid);
    return beneficiary.beneficiary_uuid;
  };
  const only = async (uuid) => (await read(uuid)).destinations[0];
  const edit = async (d, details = bank()) => (
    await ok(`${B}/update-destination`, { destination_uuid: d.destination_uuid, ...details })).destination;
  const decision = (d, status) => ({
    destination_uuid: d.destination_uuid, status, updated_at: d.updated_at,
    ...(status === 'rejected' ? { reason: 'SO-3821' } : {}),
  });
  const decide = async (d, status) => (await ok(`${B}/destination-change-status`, decision(d, status))).destination;
  const version = (d) => ({ destination_uuid: d.destination_uuid, updated_at: d.updated_at });
  const bulk = (action) => `${B}/destination/${action}-pending-bulk-by-beneficiary`;

  try {
    await test.step('an edit is allowed in pending, approved and rejected and leads to review', async () => {
      const uuid = await create('edit');
      const pending = await edit(await only(uuid));
      expect(pending).toMatchObject({ status: 'pending', approved_at: '' });
      expect((await read(uuid)).status).toBe('pending');

      const approved = await decide(pending, 'approved');
      const details = bank();
      const edited = await edit(approved, details);
      expect(edited).toMatchObject({
        status: 'pending', approved_at: approved.approved_at, bank_account_number: details.bank_account_number,
      });
      expect(await read(uuid)).toMatchObject({ status: 'pending_changes', can_be_archived: false });
      await refused(`${B}/archive`, { beneficiary_uuid: uuid }, { code: 'not_allowed' });

      const rejected = await decide(edited, 'rejected');
      expect(rejected).toMatchObject({ status: 'rejected', bank_account_number: details.bank_account_number });
      expect(await edit(rejected)).toMatchObject({ status: 'pending', changed_status_reason: '' });
      expect((await read(uuid)).status).toBe('pending_changes');

      const deleted = await add(uuid);
      await ok(`${B}/destination/delete-destination`, { destination_uuid: deleted.destination_uuid, reason: 'SO-3821' });
      await refused(`${B}/update-destination`, { destination_uuid: deleted.destination_uuid, ...bank() }, { code: 'not_allowed' });
    });

    await test.step('the rail is fixed once the details were approved', async () => {
      const uuid = await create('rail');
      let d = await only(uuid);
      d = await edit(d, bank(d.bank_account_number, 'rtc'));
      expect(d, 'never approved: the rail may change').toMatchObject({ rail: 'rtc', status: 'pending' });
      d = await edit(await decide(d, 'rejected'), bank(d.bank_account_number));
      expect(d, 'rejected, never approved').toMatchObject({ rail: 'eft', status: 'pending' });

      const states = {
        approved: () => decide(d, 'approved'),
        'edited after approve': () => edit(d),
        'rejected after approve': () => decide(d, 'rejected'),
      };
      for (const [label, move] of Object.entries(states)) {
        d = await move();
        for (const path of ['update-destination', 'edit-or-create-destination']) {
          for (const details of [bank(d.bank_account_number, 'rtc'), wallet()]) {
            await refused(`${B}/${path}`, { destination_uuid: d.destination_uuid, ...details }, { code: 'not_allowed', field: 'rail' });
          }
        }
        expect(await only(uuid), `${label}: nothing written`).toEqual(d);
      }
      expect(await add(uuid, bank(d.bank_account_number, 'rtc'))).toMatchObject({ rail: 'rtc', status: 'pending' });
    });

    await test.step('an edit cannot take an account that is already used', async () => {
      const first = await create('dup-a', 2);
      const [a1, a2] = (await read(first)).destinations;
      const b1 = await only(await create('dup-b'));
      const taken = { code: 'account_already_exists', field: 'bank_account_number' };
      const update = `${B}/update-destination`;
      await refused(update, { destination_uuid: b1.destination_uuid, ...bank(a1.bank_account_number) }, taken);
      await refused(update, { destination_uuid: b1.destination_uuid, ...bank(a1.bank_account_number, 'rtc') }, taken);
      await refused(update, { destination_uuid: a2.destination_uuid, ...bank(a1.bank_account_number) }, taken);
      expect(await edit(a2, bank(a1.bank_account_number, 'rtc')), 'same payee, other rail').toMatchObject({ rail: 'rtc' });
    });

    await test.step('a decision applies only to the reviewed version', async () => {
      const uuid = await create('version', 3);
      const reviewed = (await read(uuid)).destinations;
      await nextSecond();
      await edit(reviewed[1]);
      const before = await read(uuid);
      const change = `${B}/destination-change-status`;
      for (const status of ['approved', 'rejected']) await refused(change, decision(reviewed[1], status), { sub_code: STALE });
      await refused(change, { ...decision(reviewed[1], 'approved'), updated_at: undefined }, { field: 'updated_at' });

      const body = { beneficiary_uuid: uuid, reason: 'SO-3821' };
      const empty = { code: 'should_not_be_empty' };
      const fresh = before.destinations.map(version);
      for (const action of ['approve', 'reject']) {
        await refused(bulk(action), { ...body, destinations: reviewed.map(version) }, { sub_code: STALE });
        await refused(bulk(action), { ...body, destinations: [] }, empty);
        await refused(bulk(action), { ...body, destinations: [fresh[0], fresh[0]] }, { code: 'invalid_value' });
      }
      expect(await read(uuid), 'refused decisions write nothing').toEqual(before);

      expect(await ok(bulk('approve'), { ...body, destinations: fresh.slice(0, 2) })).toMatchObject({ destinations_processed: 2 });
      const after = await read(uuid);
      expect(after.destinations.map((d) => d.status).sort()).toEqual(['approved', 'approved', 'pending']);
      await refused(bulk('approve'), { ...body, destinations: after.destinations.map(version) }, { sub_code: STALE });
    });

    await test.step('a submitted batch keeps its snapshot; one-time details are edited on the line', async () => {
      const uuid = await create('batch');
      const d = await decide(await only(uuid), 'approved');
      const batch = (await ok(`${P}/batch/create`, { name: `qa-SO-3821-${STAMP}`, client_batch_reference: 'qa-SO-3821' })).batch.batch_uuid;
      batches.push(batch);
      const oneTime = (destination) => ({
        is_one_time: true, beneficiary: { display_name: `qa-SO-3821-one-time-${STAMP}` }, destination,
      });
      await ok(`${P}/batch/draft-line/add`, { batch_uuid: batch, destination_uuid: d.destination_uuid, amount: '10.00', reference: 'CAT' });
      await ok(`${P}/batch/draft-line/add`, { batch_uuid: batch, amount: '15.00', reference: 'ONE', beneficiary: oneTime(bank()) });
      expect((await ok(`${P}/batch/status/submit`, { batch_uuid: batch, force_submit: true })).submit_status).toBe('success');
      const lines = async () => Object.fromEntries(
        (await api.getBatchByUuid(batch, { include_items: true })).result.batch.line_items.map((line) => [line.reference, line]));

      const before = await lines();
      expect((await edit(d)).status).toBe('pending');
      expect((await lines()).CAT.payment_snapshot, 'the payment keeps the submitted details').toEqual(before.CAT.payment_snapshot);

      const { line_uuid: lineUuid, destination } = before.ONE;
      await refused(`${B}/update-destination`, { destination_uuid: destination.destination_uuid, ...bank() }, { code: 'not_allowed' });
      const update = (details, amount) => ({
        line_uuid: lineUuid, amount, reference: 'ONE', one_time_beneficiary: oneTime(details),
      });
      await refused(`${P}/batch/line/update`, update(wallet(), '15.00'), { code: 'invalid_value', field: 'amount' });
      await ok(`${P}/batch/line/update`, update(wallet(), '20.00'));
      expect((await lines()).ONE.payment_snapshot.rail).toBe('e-wallet');
    });
  } finally {
    // Lines go first: a beneficiary with a line in a deleted batch cannot be archived (SO-5523)
    for (const batch of batches) {
      await post(`${P}/batch/status/return-for-edit`, { batch_uuid: batch, reason: 'SO-3821 cleanup' });
      const items = (await api.getBatchByUuid(batch, { include_items: true })).result.batch.line_items || [];
      for (const line of items) await post(`${P}/batch/line/delete`, { line_uuid: line.line_uuid, reason: 'SO-3821 cleanup' });
      const { status, body } = await post(`${P}/batch/status/mark-deleted`, { batch_uuid: batch, reason: 'SO-3821 cleanup' });
      expect.soft(status, `delete batch: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
    for (const uuid of beneficiaries) {
      for (const d of (await read(uuid)).destinations || []) {
        await post(`${B}/destination/delete-destination`, { destination_uuid: d.destination_uuid, reason: 'SO-3821 cleanup' });
      }
      const { status, body } = await post(`${B}/archive`, { beneficiary_uuid: uuid });
      expect.soft(status, `archive ${uuid}: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
  }
});
