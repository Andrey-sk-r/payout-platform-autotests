// WAIT FOR MERGE: SO-4742 — one pair of approve codes confirms one batch, even for two simultaneous approves.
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

test.skip(process.env.RUN_SO4742 !== 'true', 'WAIT_FOR_MERGE_TO_REGRESS_SO-4742: see README.md');
test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true', 'Approves a R1 batch scheduled in 30 days and cancels it.');

test('SO-4742: two parallel approves with the same codes, exactly one passes', async ({ playwright }) => {
  const api = await client(playwright);
  const stamp = Date.now().toString().slice(-9);
  const name = `qa-SO-4742-${stamp}`;
  const schedule = `${new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)} 10:00:00`;
  const phone = String((await api.me()).result.user.phone);
  const codes = { phone_otp: phone.slice(-6), email_otp: testOtp() };
  const batches = [];
  const status = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch.status;
  let destination;
  try {
    for (let i = 0; i < 3; i += 1) {
      const { batch } = await ok(api.createBatch({ name: `${name}-${i}`, scheduled_at_sast: schedule }), 'create batch');
      batches.push(batch.batch_uuid);
      const target = destination ? { destination_uuid: destination.destination_uuid } : {
        beneficiary: { is_one_time: false, beneficiary: { display_name: name }, destination: { rail: 'eft', bank_identifier: 'fnb', bank_account_number: `62${stamp}` } },
      };
      const added = await ok(api.addBatchDraftLine({ batch_uuid: batch.batch_uuid, amount: '1.00', reference: 'SO4742', ...target }), 'add line');
      if (!destination) {
        destination = added.batch.draft_line_items[0].destination;
        await ok(api.changeBeneficiaryDestinationStatus({ destination_uuid: destination.destination_uuid, status: 'approved', updated_at: destination.updated_at }), 'approve destination');
      }
      await ok(api.submitBatch({ batch_uuid: batch.batch_uuid }), 'submit');
      const saved = (await api.getBatchByUuid(batch.batch_uuid)).result.batch;
      expect(saved.scheduled_at_sast, 'never approve an immediate payment').toBe(schedule);
    }
    await ok(api.requestBatchApprovalOtp({ batch_uuid: batches[0] }), 'request codes');
    const race = await Promise.all(batches.slice(0, 2).map(async (uuid) => {
      const response = await api.approveBatch({ batch_uuid: uuid, ...codes });
      return { http: response.status(), body: await response.json() };
    }));
    expect(race.map((r) => r.http).sort()).toEqual([200, 400]);
    expect(race.find((r) => r.http === 200).body.result.approve_status).toBe('success');
    expect(race.find((r) => r.http === 400).body.error.code).toBe('otp_invalid');
    expect((await Promise.all(batches.slice(0, 2).map(status))).sort()).toEqual(['approved', 'submitted']);
    const reused = await api.approveBatch({ batch_uuid: batches[2], ...codes });
    expect((await reused.json()).error.code, 'spent codes').toBe('otp_invalid');
    expect(await status(batches[2])).toBe('submitted');
  } finally {
    for (const uuid of batches) {
      if (await status(uuid) === 'approved') await ok(api.cancelScheduledBatch({ batch_uuid: uuid, reason: 'SO-4742 cleanup' }), 'cancel scheduled');
      await api.markBatchDeleted({ batch_uuid: uuid });
    }
  }
});
