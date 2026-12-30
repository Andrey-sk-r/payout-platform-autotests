// WAIT_FOR_MERGE_TO_REGRESS_SO-3812
// SO-3812: any write of a line of a submitted / returned_for_edit batch re-takes its payment snapshot, the
// fee and the totals; approve takes approved data only. The code lives in the epic branch SO-2705. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3812 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3812: the epic SO-2705 is not in master yet (README.md)');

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

// One test with soft checks: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3812: snapshot follows every line write', async ({ playwright }) => {
  test.setTimeout(18 * 60_000);
  const context = await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
  // Asked without a token, before the login: a stand without the epic has no refresh-snapshot route.
  const probe = await (await context.post(`${PREFIX}batch/line/refresh-snapshot`, { data: {} })).json();
  test.skip(probe.error?.sub_code === 'route_not_found', 'the epic SO-2705 is not deployed on this stand');

  const api = new PayoutApiClient(context);
  // Reuse a verified, organisation-scoped test session from the runner.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const call = async (route, data) => {
    const response = await api.post(`${PREFIX}${route}`, { data });
    const body = await response.json();
    return { http: response.status(), code: body.error?.code, subCode: body.error?.sub_code, result: body.result };
  };
  const post = async (route, data) => {
    const answer = await call(route, data);
    expect(answer.http, `${route}: ${answer.code}/${answer.subCode}`).toBe(200);
    return answer.result;
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await post('auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const schedule = `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;
  const recipients = {};
  const batches = {};
  let sequence = 0;

  const details = (rail) => {
    sequence += 1;
    return { rail, bank_identifier: 'fnb', bank_account_number: `62${stamp.slice(-7)}${String(sequence).padStart(2, '0')}` };
  };
  const decide = async (key, status) => {
    const response = await api.get(`${PREFIX}beneficiary/get-details`, {
      params: { beneficiary_uuid: recipients[key].beneficiary },
    });
    const { updated_at } = findDeep(await response.json(), 'destinations')
      .find((item) => item.destination_uuid === recipients[key].destination);
    await post('beneficiary/destination-change-status', {
      destination_uuid: recipients[key].destination, status, updated_at, reason: 'SO-3812',
    });
  };
  const editCatalog = async (key, rail) => {
    recipients[key].details = details(rail);
    await post('beneficiary/update-destination', { destination_uuid: recipients[key].destination, ...recipients[key].details });
  };
  const recipient = async (key, rail, approved = true) => {
    const beneficiary = findDeep(await post('beneficiary/create', {
      display_name: `qa-SO-3812-${key}-${stamp}`, creator_comment: 'SO-3812',
    }), 'beneficiary_uuid');
    recipients[key] = { beneficiary, details: details(rail) };
    recipients[key].destination = findDeep(await post('beneficiary/create-destination', {
      beneficiary_uuid: beneficiary, ...recipients[key].details,
    }), 'destination_uuid');
    if (approved) await decide(key, 'approved');
  };
  const batchOf = async (key) => (await api.getBatchByUuid(batches[key], { include_items: true })).result.batch;
  const lineOf = async (key, ref) => (await batchOf(key)).line_items.find((item) => item.internal_reference === ref);
  const add = (key, ref, recipientKey, amount) => call('batch/line/add', {
    batch_uuid: batches[key], destination_uuid: recipients[recipientKey].destination, amount, reference: ref, internal_reference: ref,
  });
  const update = async (key, ref, recipientKey, amount, extra = {}) => call('batch/line/update', {
    line_uuid: (await lineOf(key, ref)).line_uuid, destination_uuid: recipients[recipientKey].destination,
    amount, reference: ref, internal_reference: ref, ...extra,
  });
  const submit = (key) => post('batch/status/submit', { batch_uuid: batches[key], force_submit: true });
  const returnForEdit = (key) => post('batch/status/return-for-edit', { batch_uuid: batches[key], reason: 'SO-3812' });
  const submittedBatch = async (key, lines) => {
    const name = `qa-SO-3812-${key}-${stamp}`;
    batches[key] = findDeep(await post('batch/create', {
      name, client_batch_reference: name, scheduled_at_sast: schedule,
    }), 'batch_uuid');
    for (const [ref, recipientKey, amount] of lines) {
      await post('batch/draft-line/add', {
        batch_uuid: batches[key], destination_uuid: recipients[recipientKey].destination, amount, reference: ref, internal_reference: ref,
      });
    }
    await submit(key);
  };

  // The whole snapshot belongs to one recipient, equals the line, and the batch totals equal the sum of the lines.
  const expectWhole = async (label, key, ref, recipientKey, amount) => {
    const batch = await batchOf(key);
    const line = batch.line_items.find((item) => item.internal_reference === ref);
    const { payment_snapshot: snapshot } = line;
    const expected = recipients[recipientKey];
    expect.soft({
      stage: snapshot.stage, name: snapshot.beneficiary_name, rail: snapshot.rail,
      account: snapshot.credentials?.bank_account_number, amount: cents(snapshot.amount), fee: cents(snapshot.fee_amount),
      lineAmount: cents(line.amount), lineFee: cents(line.fee_amount),
    }, label).toEqual({
      stage: 'submit', name: `qa-SO-3812-${recipientKey}-${stamp}`, rail: expected.details.rail,
      account: expected.details.bank_account_number, amount: cents(amount), fee: fees[expected.details.rail],
      lineAmount: cents(amount), lineFee: fees[expected.details.rail],
    });
    const sum = (field) => batch.line_items.reduce((total, item) => total + cents(item[field]), 0);
    expect.soft([cents(batch.total_amount), cents(batch.total_fee_amount), cents(batch.grand_total)], `${label}: totals`)
      .toEqual([sum('amount'), sum('fee_amount'), sum('amount') + sum('fee_amount')]);
    return line;
  };
  const fees = {};

  try {
    await recipient('A', 'eft');
    await recipient('B', 'rtc');
    await recipient('P', 'eft', false);
    await recipient('W', 'eft');
    await submittedBatch('main', [['eft', 'A', '1.00'], ['rtc', 'B', '1.00']]);
    fees.eft = cents((await lineOf('main', 'eft')).fee_amount);
    fees.rtc = cents((await lineOf('main', 'rtc')).fee_amount);

    // TC2: a line added after Submit gets a snapshot, a pending destination included.
    expect((await add('main', 'L', 'A', '10.00')).http).toBe(200);
    const added = await expectWhole('added', 'main', 'L', 'A', '10.00');
    expect((await add('main', 'PL', 'P', '3.00')).http).toBe(200);
    const pending = await expectWhole('added, pending', 'main', 'PL', 'P', '3.00');
    expect.soft(pending.payment_snapshot.destination_status_at_snapshot).toBe('pending');

    // TC3: amount, reference and recipient in a submitted batch.
    await new Promise((resolve) => { setTimeout(resolve, 1100); });
    expect((await update('main', 'L', 'A', '10.00', { reference: 'new ref' })).http).toBe(200);
    const byReference = await expectWhole('reference', 'main', 'L', 'A', '10.00');
    expect.soft(byReference.payment_snapshot.taken_at, 're-taken').not.toBe(added.payment_snapshot.taken_at);
    expect((await update('main', 'L', 'B', '12.50')).http).toBe(200);
    await expectWhole('recipient, rail and amount', 'main', 'L', 'B', '12.50');
    expect((await update('main', 'L', 'A', '11.00')).http).toBe(200);
    await expectWhole('recipient back', 'main', 'L', 'A', '11.00');

    // TC6: marking a line and taking the mark off do not touch the payment data.
    const { line_uuid: lineUuid, payment_snapshot: beforeMark } = await lineOf('main', 'L');
    await post('batch/line/mark-for-edit', { line_uuid: lineUuid, reason: 'SO-3812' });
    await post('batch/line/cancel-mark-for-edit', { line_uuid: lineUuid });
    expect.soft((await lineOf('main', 'L')).payment_snapshot, 'mark').toEqual(beforeMark);

    // TC18: a refused edit leaves the line as it was.
    for (const amount of ['0', '-5']) expect.soft((await update('main', 'L', 'B', amount)).http, amount).toBe(400);
    expect.soft((await lineOf('main', 'L')).payment_snapshot, 'refused edit').toEqual(beforeMark);

    // TC19: parallel edits — refused or written whole, never mixed, no server fault.
    const parallel = await Promise.all([
      update('main', 'L', 'A', '20.00'), update('main', 'L', 'B', '21.00'), update('main', 'L', 'A', '22.00'),
    ]);
    for (const answer of parallel) expect.soft(answer.http).toBeLessThan(500);
    const winner = cents((await lineOf('main', 'L')).amount) / 100;
    await expectWhole('parallel', 'main', 'L', winner === 21 ? 'B' : 'A', String(winner));

    // TC4, TC5: both ways to edit a line of a returned batch — a marked line and a queued one with a pending destination.
    expect((await update('main', 'L', 'A', '11.00')).http).toBe(200);
    await post('batch/line/mark-for-edit', { line_uuid: lineUuid, reason: 'SO-3812' });
    await returnForEdit('main');
    await editCatalog('A', 'eft');
    await decide('A', 'approved');
    expect((await update('main', 'L', 'A', '13.00')).http).toBe(200);
    expect.soft((await expectWhole('marked line', 'main', 'L', 'A', '13.00')).sub_status).toBe('edited');
    await editCatalog('P', 'eft');
    expect((await update('main', 'PL', 'P', '4.00')).http).toBe(200);
    expect.soft((await expectWhole('queued line', 'main', 'PL', 'P', '4.00')).sub_status || null).toBeNull();

    // TC13: Submit after a return takes the new rail of an untouched line together with its fee.
    await editCatalog('P', 'rtc');
    await decide('P', 'approved');
    await submit('main');
    await expectWhole('resubmit', 'main', 'PL', 'P', '4.00');

    // TC12, TC14: only the edited line got new details; both normal and legacy force approval must refuse drift.
    await submittedBatch('drift', [['W1', 'W', '1.00'], ['W2', 'W', '1.00']]);
    await editCatalog('W', 'eft');
    await decide('W', 'approved');
    expect((await update('drift', 'W1', 'W', '2.00')).http).toBe(200);
    await expectWhole('edited line', 'drift', 'W1', 'W', '2.00');
    let otpRequested = false;
    const approve = async (extra = {}, expectSuccess = false) => {
      // Never approve without a launch date: such a batch is paid at once.
      expect((await batchOf('drift')).scheduled_at_sast, 'launch date').toBe(schedule);
      if (process.env.PLATFORM_APPROVAL_PHONE_OTP && !otpRequested && expectSuccess) {
        const requested = await api.requestBatchApprovalOtp({ batch_uuid: batches.drift });
        expect(requested.ok(), 'request approval codes').toBe(true);
        otpRequested = true;
      }
      return call('batch/approve', { batch_uuid: batches.drift, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: testOtp(), ...extra });
    };
    const refused = await approve();
    expect.soft([refused.http, refused.subCode]).toEqual([400, 'batch_payment_data_changed']);
    const reason = 'SO-3812 force reason';
    const forced = await approve({ force_approve: true, reason });
    expect.soft([forced.http, forced.subCode]).toEqual([400, 'batch_payment_data_changed']);
    expect((await batchOf('drift')).status).toBe('submitted');
    // PR #4169 requires return/edit/resubmit before ordinary approval. Review both lines and refresh their snapshots.
    // Checker marks both queued approved-destination lines before returning the batch.
    for (const ref of ['W1', 'W2']) await post('batch/line/mark-for-edit', { line_uuid: (await lineOf('drift', ref)).line_uuid, reason: 'SO-3812 drift review' });
    await returnForEdit('drift');
    for (const [ref, amount] of [['W1', '2.00'], ['W2', '1.00']]) {
      const answer = await update('drift', ref, 'W', amount);
      expect(answer.http, ref + ': ' + answer.code + '/' + answer.subCode).toBe(200);
      await expectWhole('reviewed drift ' + ref, 'drift', ref, 'W', amount);
    }
    const submitted = await submit('drift');
    expect(submitted?.submit_status, 'resubmission result').toBe('success');
    expect((await batchOf('drift')).status, 'resubmission status').toBe('submitted');
    await expectWhole('resubmitted W1', 'drift', 'W1', 'W', '2.00');
    await expectWhole('resubmitted W2', 'drift', 'W2', 'W', '1.00');
    const answer = await approve({}, true);
    expect(answer.http, 'normal approve after review: '+answer.code+'/'+answer.subCode).toBe(200);
    expect(answer.result?.approve_status, 'approval result: '+JSON.stringify(answer.result?.validation_errors || [])).toBe('success');
    const approved = await batchOf('drift');
    for (const line of approved.line_items) {
      expect.soft([line.payment_snapshot.stage, line.payment_snapshot.credentials.bank_account_number])
        .toEqual(['approve', recipients.W.details.bank_account_number]);
    }

    // TC16: the history has a readable name of the event and the reason of the force (both failed on 23.12.2026).
    const history = await (await api.get(`${PREFIX}batch/audit-log/get-history`, {
      params: { batch_uuid: batches.drift, limit: 100 },
    })).json();
    expect.soft(history.result.audit_log.map((entry) => entry.summary)).not.toContain('Event occurred');
    // The compatibility reason is now ignored; no force approval event should be produced.
    expect.soft(history.result.audit_log.some(e => /BatchForceApproved|Force Approved/i.test(e.action_type || ''))).toBe(false);

    // TC17: nothing writes a line of an approved batch, the catalogue does not reach it.
    await editCatalog('W', 'eft');
    const [{ line_uuid: approvedLine }] = approved.line_items;
    expect.soft((await update('drift', 'W1', 'W', '9.00')).code).toBe('not_allowed');
    expect.soft((await add('drift', 'W3', 'A', '1.00')).code).toBe('not_allowed');
    expect.soft((await call('batch/line/mark-for-edit', { line_uuid: approvedLine, reason: 'SO-3812' })).code).toBe('not_allowed');
    const untouched = await batchOf('drift');
    expect.soft(untouched.line_items.map((line) => line.payment_snapshot)).toEqual(approved.line_items.map((line) => line.payment_snapshot));
  } finally {
    for (const [key, batchUuid] of Object.entries(batches)) {
      if ((await batchOf(key)).status === 'approved') await call('batch/status/scheduled-cancel', { batch_uuid: batchUuid });
      await call('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3812 cleanup' });
      // Lines go first: a recipient of a deleted batch cannot be archived (SO-5523).
      for (const line of (await batchOf(key)).line_items || []) {
        await call('batch/line/delete', { batch_uuid: batchUuid, line_uuid: line.line_uuid, reason: 'SO-3812 cleanup' });
      }
      await call('batch/status/mark-deleted', { batch_uuid: batchUuid });
    }
    for (const { beneficiary, destination } of Object.values(recipients)) {
      if (destination) await call('beneficiary/destination/delete-destination', { destination_uuid: destination, reason: 'SO-3812 cleanup' });
      await call('beneficiary/archive', { beneficiary_uuid: beneficiary, is_archived: true });
    }
    await context.dispose();
  }
});
