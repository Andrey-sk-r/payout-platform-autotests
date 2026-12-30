// WAIT FOR MERGE: SO-4886 — a pending destination made by a draft line goes away with its last line.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function client(playwright) {
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  return api;
}

async function ok(responsePromise, label) {
  const response = await responsePromise;
  const body = await response.json();
  expect(response.status(), `${label}: ${JSON.stringify(body.error || '')}`).toBe(200);
  return body.result;
}

test.skip(process.env.RUN_SO4886 !== 'true', 'WAIT_FOR_MERGE_TO_REGRESS_SO-4886: see README.md');
test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true', 'Creates drafts and beneficiaries, submits nothing.');

test('SO-4886: automatic pending destinations are cleaned up, used and manual ones stay', async ({ playwright }) => {
  const api = await client(playwright);
  const stamp = Date.now().toString().slice(-7);
  const name = `qa-SO-4886-${stamp}`;
  const account = (n) => `62${stamp}0${n}`;
  const bank = (n) => ({ rail: 'eft', bank_identifier: 'fnb', bank_account_number: account(n) });
  const drafts = [];
  const draft = async () => {
    const { batch } = await ok(api.createBatch({ name: `${name}-${drafts.length}` }), 'create draft');
    drafts.push(batch.batch_uuid);
    return batch.batch_uuid;
  };
  const addLine = async (batchUuid, target) => {
    const { batch } = await ok(api.addBatchDraftLine({ batch_uuid: batchUuid, amount: '1.00', reference: 'SO4886', ...target }), 'add line');
    const line = batch.draft_line_items.reduce((a, b) => (a.line_uuid > b.line_uuid ? a : b));
    return { line: line.line_uuid, destination: line.destination.destination_uuid, updatedAt: line.destination.updated_at, beneficiary: line.destination.beneficiary.beneficiary_uuid };
  };
  const inline = (n, displayName = name) => ({ beneficiary: { is_one_time: false, beneficiary: { display_name: displayName }, destination: bank(n) } });
  const deleteLine = (uuid) => ok(api.post('/v1/payout-platform/batch/draft-line/delete', { data: { line_uuid: uuid } }), 'delete line');
  const read = async (uuid) => (await api.getBeneficiaryDetails(uuid)).result.beneficiary.beneficiary;
  const state = async (uuid) => Object.fromEntries((await read(uuid)).destinations.map((d) => [d.bank_account_number, d.status]));
  try {
    const [a, b] = [await draft(), await draft()];
    const first = await addLine(a, inline(1));
    await ok(api.changeBeneficiaryDestinationStatus({ destination_uuid: first.destination, status: 'approved', updated_at: first.updatedAt }), 'approve');

    const typo = await addLine(a, inline(2));
    const shared = await addLine(b, inline(2));
    expect(shared.destination).toBe(typo.destination);
    await ok(api.post('/v1/payout-platform/batch/draft-line/update', { data: { line_uuid: typo.line, amount: '1.00', destination_uuid: first.destination } }), 'move the line back');
    expect(await state(first.beneficiary), 'another draft still uses it').toEqual({ [account(1)]: 'approved', [account(2)]: 'pending' });
    await deleteLine(shared.line);
    expect(await state(first.beneficiary), 'no line uses it').toEqual({ [account(1)]: 'approved' });

    await addLine(b, inline(3));
    await ok(api.markBatchDeleted({ batch_uuid: b }), 'delete the draft');
    expect(await state(first.beneficiary), 'gone with its draft').toEqual({ [account(1)]: 'approved' });

    await ok(api.createBeneficiaryDestination({ beneficiary_uuid: first.beneficiary, ...bank(4) }), 'manual destination');
    await deleteLine((await addLine(a, inline(4))).line);
    expect(await state(first.beneficiary), 'a manual one stays').toEqual({ [account(1)]: 'approved', [account(4)]: 'pending' });

    const solo = await addLine(a, inline(5, `${name}-solo`));
    await deleteLine(solo.line);
    expect((await read(solo.beneficiary)).is_archived, 'an automatic beneficiary without destinations').toBe(true);
  } finally {
    for (const uuid of drafts) await api.markBatchDeleted({ batch_uuid: uuid });
  }
});
