// WAIT_FOR_MERGE_TO_REGRESS_SO-3768
// SO-3768: an approved EFT/RTC batch is paid by the payment snapshot although the catalogue was edited after
// the approve; two lines of one destination get an operation each. Needs the SO-2705 epic branch.
// Pays R3.06 plus fees: only on a stand with mocked providers.
const { inflateSync } = require('node:zlib');
const { randomInt } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const PP = '/v1/payout-platform/';
const REASON = 'SO-3768 autotest';
const STAMP = Date.now().toString().slice(-7);
const LAUNCH_MINUTES = 20; // the platform refuses a launch date closer than 10 minutes
const cents = (value) => Math.round(Number(value) * 100);
const account = () => `62${String(randomInt(1e9)).padStart(9, '0')}`;

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// The proof of payment is built from the operation, so it shows the account and the name that were paid
function pdfText(buffer) {
  let text = '';
  for (let at = buffer.indexOf('stream'); at >= 0; at = buffer.indexOf('stream', at + 6)) {
    if (buffer.subarray(at - 3, at).toString() === 'end') continue;
    let start = at + 6;
    if (buffer[start] === 13) start += 1;
    if (buffer[start] === 10) start += 1;
    try { text += inflateSync(buffer.subarray(start, buffer.indexOf('endstream', start))).toString('latin1'); } catch { /* not deflated */ }
  }
  return [...text.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((match) => match[1]).join('|');
}

test.skip(process.env.RUN_SO3768 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3768: lives only in the epic branch of SO-2705. Set RUN_SO3768=true and ALLOW_MUTATING_BATCH_TESTS=true.');

test('SO-3768: EFT and RTC are paid by the snapshot after a catalogue edit', async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
  // Asked without a token, before any login: a stand without the epic answers route_not_found
  const probe = await (await request.post(`${PP}batch/line/refresh-snapshot`, { data: {} })).json();
  test.skip(probe.error?.sub_code === 'route_not_found', 'The SO-2705 epic is not deployed on this stand');

  const api = new PayoutApiClient(request);
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else {
    await api.loginWithOtp({
      email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
    });
  }
  const ok = async (response, label) => {
    expect(response.ok(), `${label}: ${response.ok() ? '' : await response.text()}`).toBe(true);
    return (await response.json()).result;
  };
  const send = async (path, data) => ok(await api.post(`${PP}${path}`, { data }), path);
  const read = async (path, params) => ok(await api.get(`${PP}${path}`, { params }), path);

  const approveDetails = async (payee) => {
    const { list } = await read('beneficiary/destination-list', { beneficiary_uuid: payee.uuid, limit: 100, offset: 0 });
    const { updated_at } = list.find((item) => item.destination_uuid === payee.destination);
    await send('beneficiary/destination-change-status', { destination_uuid: payee.destination, status: 'approved', updated_at });
  };
  const bank = (payee, number) => ({ rail: payee.rail, bank_identifier: 'fnb', bank_account_number: number });
  const payees = [];
  const createPayee = async (rail) => {
    const payee = { rail, name: `qa-SO-3768-${rail}-${STAMP}`, account: account() };
    payee.uuid = (await send('beneficiary/create', { display_name: payee.name, creator_comment: REASON })).beneficiary.beneficiary_uuid;
    payees.push(payee);
    payee.destination = (await send('beneficiary/create-destination', {
      beneficiary_uuid: payee.uuid, ...bank(payee, payee.account),
    })).destination.destination_uuid;
    await approveDetails(payee);
    return payee;
  };

  let batchUuid;
  const batchOf = async () => (await read('batch/get-by-uuid', { batch_uuid: batchUuid, include_items: true })).batch;
  const balance = async () => cents((await read('dashboard/get', {})).dashboard.tenant_account.balance);

  try {
    const eft = await createPayee('eft');
    const rtc = await createPayee('rtc');
    // Two lines of one destination and of one amount: the operations must not be merged
    const expected = { EFT1: { payee: eft, amount: '1.01' }, EFT2: { payee: eft, amount: '1.01' }, RTC1: { payee: rtc, amount: '1.04' } };
    const launch = new Date(Date.now() + 2 * 3600_000 + LAUNCH_MINUTES * 60_000).toISOString().slice(0, 19).replace('T', ' ');
    const name = `qa-SO-3768-${STAMP}`;
    batchUuid = (await send('batch/create', { name, client_batch_reference: name, scheduled_at_sast: launch })).batch.batch_uuid;
    for (const [reference, { payee, amount }] of Object.entries(expected)) {
      await send('batch/draft-line/add', { batch_uuid: batchUuid, destination_uuid: payee.destination, amount, reference });
    }
    await send('batch/status/submit', { batch_uuid: batchUuid, force_submit: false });

    // Never approve without a launch date: such a batch is paid at once, before the catalogue is edited
    expect((await batchOf()).scheduled_at_sast).toBe(launch);
    const before = await balance();
    if (process.env.PLATFORM_APPROVAL_PHONE_OTP) await ok(await api.requestBatchApprovalOtp({ batch_uuid: batchUuid }), 'request approval codes');
    const approved = await ok(await api.approveBatch({ batch_uuid: batchUuid, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: testOtp() }), 'approve');
    expect(approved.approve_status).toBe('success');

    for (const payee of [eft, rtc]) {
      payee.newAccount = account();
      await send('beneficiary/update-destination', { destination_uuid: payee.destination, ...bank(payee, payee.newAccount) });
      await approveDetails(payee);
      await send('beneficiary/update', { beneficiary_uuid: payee.uuid, display_name: `${payee.name}-new`, creator_comment: REASON });
    }
    const frozen = await batchOf();
    expect(frozen.status, 'the catalogue was edited before the launch').toBe('approved');
    for (const line of frozen.line_items) expect(line.operation_uuid || '').toBe('');

    await expect.poll(async () => (await batchOf()).status, { timeout: (LAUNCH_MINUTES + 12) * 60_000, intervals: [15_000] })
      .toBe('completed_success');

    const paid = await batchOf();
    expect(paid.line_items).toHaveLength(3);
    expect(new Set(paid.line_items.map((line) => line.operation_uuid)).size, 'one operation per line').toBe(3);
    for (const line of paid.line_items) {
      const { payee, amount } = expected[line.reference];
      expect(line, line.reference).toMatchObject({ status: 'success', operation_type: 'eft_withdraw' });
      expect(cents(line.amount), line.reference).toBe(cents(amount));
      expect(line.payment_snapshot, line.reference).toMatchObject({
        rail: payee.rail, stage: 'approve', beneficiary_name: payee.name, amount: line.amount, fee_amount: line.fee_amount,
      });
      expect(line.destination.bank_account_number, `${line.reference}: catalogue`).toBe(payee.newAccount);

      const proof = await api.get(`${PP}batch/line/proof-of-payment-pdf`, { params: { line_uuid: line.line_uuid } });
      expect(proof.ok(), `${line.reference}: proof of payment`).toBe(true);
      const fields = pdfText(await proof.body()).split('|');
      expect(fields, `${line.reference}: paid account`).toContain(payee.account);
      expect(fields, `${line.reference}: paid name`).toContain(payee.name);
      expect(fields, `${line.reference}: operation`).toContain(line.operation_uuid);
      expect(fields, `${line.reference}: amount`).toContain(`R ${Number(amount).toFixed(2)}`);
      expect(fields, `${line.reference}: live account`).not.toContain(payee.newAccount);
    }
    // Holds only while nobody else pays from the same account
    const debit = paid.line_items.reduce((sum, line) => sum + cents(line.amount) + cents(line.fee_amount), 0);
    expect(cents(paid.grand_total)).toBe(debit);
    expect.soft(before - await balance(), 'debit of the account').toBe(debit);
  } finally {
    // A failed run must not leave a batch that is still to be paid
    if (batchUuid) {
      const { status } = await batchOf();
      if (status === 'approved') await api.post(`${PP}batch/status/scheduled-cancel`, { data: { batch_uuid: batchUuid, reason: REASON } });
      if (['approved', 'submitted'].includes(status)) await api.post(`${PP}batch/status/return-for-edit`, { data: { batch_uuid: batchUuid, reason: REASON } });
      const left = await batchOf();
      if (['draft', 'submitted', 'returned_for_edit'].includes(left.status)) {
        for (const line of left.line_items || []) await api.post(`${PP}batch/line/delete`, { data: { line_uuid: line.line_uuid, reason: REASON } });
        for (const line of left.draft_line_items || []) await api.post(`${PP}batch/draft-line/delete`, { data: { line_uuid: line.line_uuid } });
        await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batchUuid, reason: REASON } });
      }
    }
    // A paid line keeps its beneficiary from being archived by design, the details can be deleted
    for (const { uuid, destination } of payees) {
      if (destination) await api.post(`${PP}beneficiary/destination/delete-destination`, { data: { destination_uuid: destination, reason: REASON } });
      await api.post(`${PP}beneficiary/archive`, { data: { beneficiary_uuid: uuid } });
    }
    await request.dispose();
  }
});
