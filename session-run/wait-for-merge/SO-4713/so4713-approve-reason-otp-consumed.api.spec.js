// WAIT FOR MERGE: SO-4713 — batch/approve counts the force approve reason in characters before escaping and
// says in `otp_consumed` whether the refusal spent the one-time codes. The code lives in the epic branch
// SO-2705 (PR 2943), not in master. Nothing is approved here. See README.md.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4713 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4713: the epic SO-2705 is not in master yet (README.md)');

const NO_BATCH = '00000000-0000-4000-8000-000000004713';

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function okJson(response, label) {
  await expect(response, label).toBeOK();
  return response.json();
}

function findDeep(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  if (value[key]) return value[key];
  for (const child of Object.values(value)) {
    const found = findDeep(child, key);
    if (found) return found;
  }
  return undefined;
}

// One test with soft checks: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-4713: reason limit in characters, otp_consumed on a refusal before the codes', async ({ playwright }) => {
  test.setTimeout(180_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) {
    const switched = await okJson(await api.post('/v1/payout-platform/auth/switch-organisation', { data: { organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID') } }), 'switch organisation');
    api.accessToken = switched.result.access_token;
  }

  const facts = [];
  const approve = async (label, data) => {
    const response = await api.approveBatch(data);
    const body = await response.json();
    facts.push({
      label,
      http: response.status(),
      error: body.error && {
        code: body.error.code, sub_code: body.error.sub_code, field: body.error.field, message: body.error.message,
        otp_consumed: body.error.otp_consumed,
      },
      result: body.result && {
        approve_status: body.result.approve_status,
        batch_status: body.result.batch?.status,
        otp_consumed: body.result.otp_consumed,
        has_otp_consumed: 'otp_consumed' in body.result,
        validation_errors: (body.result.validation_errors || []).map((e) => ({ message: e.error_message, bypassable: e.bypassable })),
      },
    });
    return { status: response.status(), body };
  };

  test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true', 'Requires an isolated scheduled pending-destination batch; no payment is executed.');
  let beneficiaryUuid, destinationUuid, batchUuid;
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const name = `qa-SO-4713-${stamp}`;
  const schedule = `${new Date(Date.now() + 30 * 86400000).toISOString().slice(0,10)} 10:00:00`;
  const codes = { phone_otp: '000000', email_otp: testOtp() };
  const readBatch = async () => (await api.getBatchByUuid(batchUuid)).result.batch;
  const assertStillSubmitted = async () => {
    const batch = await readBatch();
    // An unexpected approval is a hard failure; no further approval calls are attempted.
    expect(batch.status, 'pending destination prevents approval').toBe('submitted');
    expect(batch.scheduled_at_sast, 'never approve an immediate payment').toBe(schedule);
  };
  try {
    // Use a real isolated submitted batch for reason validation: recent API looks up the batch first.
    beneficiaryUuid = findDeep((await okJson(await api.createBeneficiary({ display_name: name, creator_comment: 'SO-4713' }), 'create beneficiary')).result, 'beneficiary_uuid');
    destinationUuid = findDeep((await okJson(await api.createBeneficiaryDestination({ beneficiary_uuid: beneficiaryUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: `62${stamp.slice(-9)}` }), 'create pending destination')).result, 'destination_uuid');
    batchUuid = findDeep((await okJson(await api.createBatch({ name, client_batch_reference: name, scheduled_at_sast: schedule }), 'create scheduled batch')).result, 'batch_uuid');
    facts.push({ label: 'data', name, beneficiaryUuid, destinationUuid, batchUuid });
    await okJson(await api.addBatchDraftLine({ batch_uuid: batchUuid, destination_uuid: destinationUuid, amount: '10.00', reference: 'SO4713', internal_reference: name }), 'add pending line');
    await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: true }), 'submit batch');
    await assertStillSubmitted();
    // PR #4169 removed force and reason validation; compatibility parameters must not bypass pending details or consume OTP.
    const refusedOnReason = [
      ['TC2 501 Cyrillic', 'я'.repeat(501), /Max len 500/],
      ['TC2 501 apostrophes', "'".repeat(501), /Max len 500/],
      ['TC3 empty', '', /.+/],
      ['TC3 spaces', '   ', /.+/],
    ];
    for (const [label, reason, message] of refusedOnReason) {
      const { status, body } = await approve(label, { batch_uuid: batchUuid, ...codes, force_approve: true, reason });
      expect.soft(status, label).toBe(200);
      expect.soft(body.result?.approve_status, label).toBe('error');
      expect.soft(body.result?.validation_errors?.length, label).toBe(1);
      expect.soft(body.result?.validation_errors?.[0]?.bypassable, label).toBe(false);
      expect.soft(body.result?.otp_consumed, label).toBe(false);
      await assertStillSubmitted();
    }
    const passedReason = [
      ['TC1 500 Cyrillic', { force_approve: true, reason: 'я'.repeat(500) }],
      ['TC1 450 apostrophes', { force_approve: true, reason: "'".repeat(450) }],
      ['TC1 500 of & and <', { force_approve: true, reason: '&<'.repeat(250) }],
      ['TC3 no force, 501 characters', { force_approve: false, reason: 'я'.repeat(501) }],
      ['TC3 no force, no reason', { force_approve: false }],
    ];
    for (const [label, data] of passedReason) {
      const { status, body } = await approve(label, { batch_uuid: batchUuid, ...codes, ...data });
      expect.soft(status, label).toBe(200);
      expect.soft(body.result?.approve_status, label).toBe('error');
      expect.soft(body.result?.validation_errors?.length, label).toBe(1);
      expect.soft(body.result?.otp_consumed, `${label}: codes not spent`).toBe(false);
      await assertStillSubmitted();
    }
    for (const label of ['TC4 refused before the codes', 'TC4 the same codes again']) {
      const { status, body } = await approve(label, { batch_uuid: batchUuid, ...codes });
      expect.soft(status, label).toBe(200);
      expect.soft(body.result?.approve_status, label).toBe('error');
      expect.soft(body.result?.validation_errors?.length, label).toBe(1);
      expect.soft(body.result?.otp_consumed, label).toBe(false);
      await assertStillSubmitted();
    }
  } finally {
    if (batchUuid) {
      const current = await readBatch();
      if (current.status === 'approved') await okJson(await api.cancelScheduledBatch({ batch_uuid: batchUuid, reason: 'SO-4713 cleanup' }), 'cancel unexpected future approval');
      if ((await readBatch()).status === 'submitted') await api.returnBatchForEdit({ batch_uuid: batchUuid, reason: 'SO-4713 cleanup' });
      const deleted = await api.markBatchDeleted({ batch_uuid: batchUuid });
      facts.push({ label: 'cleanup', batch_deleted: deleted.status() });
    }
    if (destinationUuid) await api.deleteBeneficiaryDestination({ destination_uuid: destinationUuid, reason: 'SO-4713 cleanup' });
    if (beneficiaryUuid) await api.post('/v1/payout-platform/beneficiary/archive', { data: { beneficiary_uuid: beneficiaryUuid } });
    if (process.env.SO4713_EVIDENCE_DIR) {
      fs.writeFileSync(path.join(process.env.SO4713_EVIDENCE_DIR, 'approve_facts.json'), JSON.stringify(facts, null, 2));
    }
  }
});
