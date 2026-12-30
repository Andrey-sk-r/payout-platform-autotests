// WAIT FOR MERGE: SO-3772 — batch/approve decides by the payment snapshot of the line, not by the live status of
// the destination. The code lives in the epic branch SO-2705 (PR 2943), not in master. See README.md.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3772 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3772: the epic SO-2705 is not in master yet (README.md)');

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

// One test with soft checks: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3772: approve gate by snapshot', async ({ playwright }) => {
  test.setTimeout(18 * 60_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped test session from the runner.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const post = async (route, data, label = route) => {
    const response = await api.post(`/v1/payout-platform/${route}`, { data });
    const body = await response.json();
    expect(response.status(), `${label}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await post('auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const schedule = `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;
  const recipients = {};
  const batches = {};
  const facts = [];
  let sequence = 0;

  const eft = (number) => ({ rail: 'eft', bank_identifier: 'fnb', bank_account_number: `62${stamp.slice(-7)}${String(number).padStart(2, '0')}` });
  const destinationOf = async (key) => {
    const details = await api.get('/v1/payout-platform/beneficiary/get-details', {
      params: { beneficiary_uuid: recipients[key].beneficiary },
    });
    return findDeep(await details.json(), 'destinations').find((d) => d.destination_uuid === recipients[key].destination);
  };
  const decide = async (key, status) => post('beneficiary/destination-change-status', {
    destination_uuid: recipients[key].destination, status, updated_at: (await destinationOf(key)).updated_at, reason: 'SO-3772',
  }, `${status} ${key}`);
  const edit = (key, number) => post('beneficiary/update-destination', {
    destination_uuid: recipients[key].destination, ...eft(number),
  }, `edit ${key}`);
  const recipient = async (key, approved) => {
    const number = (sequence += 1);
    const beneficiary = findDeep(await post('beneficiary/create', {
      display_name: `qa-SO-3772-${key}-${stamp}`, creator_comment: 'SO-3772',
    }), 'beneficiary_uuid');
    const destination = findDeep(await post('beneficiary/create-destination', {
      beneficiary_uuid: beneficiary, ...eft(number),
    }), 'destination_uuid');
    recipients[key] = { beneficiary, destination, number };
    if (approved) await decide(key, 'approved');
  };
  const submittedBatch = async (key, lineKeys) => {
    const name = `qa-SO-3772-${key}-${stamp}`;
    batches[key] = findDeep(await post('batch/create', {
      name, client_batch_reference: name, scheduled_at_sast: schedule,
    }), 'batch_uuid');
    for (const lineKey of lineKeys) {
      await post('batch/draft-line/add', {
        batch_uuid: batches[key], destination_uuid: recipients[lineKey].destination,
        amount: '1.00', reference: 'SO3772', internal_reference: lineKey,
      });
    }
    await post('batch/status/submit', { batch_uuid: batches[key], force_submit: true });
  };
  const batchOf = async (key) => {
    const response = await api.get('/v1/payout-platform/batch/get-by-uuid', {
      params: { batch_uuid: batches[key], include_items: true },
    });
    return (await response.json()).result.batch;
  };
  const otpRequested = new Set();
  const approve = async (key, extra = {}) => {
    const batch = await batchOf(key);
    // Never approve without a launch date: such a batch is paid at once.
    expect(batch.scheduled_at_sast, `${key}: launch date`).toBe(schedule);
    // Stage validates OTP. Request once for each batch, and reuse it on a pre-OTP refusal.
    if (process.env.PLATFORM_APPROVAL_PHONE_OTP && !otpRequested.has(key) && key === 'pass') {
      const requested = await api.requestBatchApprovalOtp({ batch_uuid: batches[key] });
      expect(requested.ok(), 'request approval codes').toBe(true);
      otpRequested.add(key);
    }
    const response = await api.approveBatch({
      batch_uuid: batches[key], phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: testOtp(), ...extra,
    });
    const body = await response.json();
    const reference = Object.fromEntries(batch.line_items.map((l) => [l.line_uuid, l.internal_reference]));
    const result = {
      http: response.status(), subCode: body.error?.sub_code, status: body.result?.approve_status,
      errors: Object.fromEntries((body.result?.validation_errors || [])
        .map((e) => [reference[e.line_uuid], { message: e.error_message, bypassable: e.bypassable }])),
    };
    facts.push({ batch: key, force: Boolean(extra.force_approve), ...result });
    return result;
  };
  const force = { force_approve: true, reason: 'SO-3772 autotest' };

  try {
    for (const key of ['plain', 'revertedSame', 'gatePlain', 'edited', 'rejected', 'drift']) await recipient(key, true);
    for (const key of ['approvedLater', 'neverApproved']) await recipient(key, false);
    await submittedBatch('pass', ['plain', 'revertedSame', 'approvedLater']);
    await submittedBatch('gate', ['gatePlain', 'edited', 'rejected', 'neverApproved']);
    await submittedBatch('drift', ['drift']);

    // The catalogue moves under the submitted batches.
    await edit('revertedSame', 51);
    await edit('revertedSame', recipients.revertedSame.number);
    await decide('approvedLater', 'approved');
    await edit('edited', 52);
    await decide('rejected', 'rejected');
    await edit('drift', 53);
    await decide('drift', 'approved');

    // TC2-TC5: refused line by line, force does not help.
    for (const extra of [{}, force]) {
      const refused = await approve('gate', extra);
      expect.soft(refused.status).toBe('error');
      expect.soft(refused.errors).toEqual({
        edited: { message: "Beneficiary payment details have status 'pending', must be 'approved'", bypassable: false },
        neverApproved: { message: "Beneficiary payment details have status 'pending', must be 'approved'", bypassable: false },
        rejected: { message: "Beneficiary payment details have status 'rejected', must be 'approved'", bypassable: false },
      });
    }
    expect.soft((await batchOf('gate')).status).toBe('submitted');

    // TC1, TC9, TC12: a pending destination passes on the snapshot of its approved version.
    expect.soft((await destinationOf('revertedSame')).status).toBe('pending');
    expect.soft((await approve('pass')).status).toBe('success');
    const passed = await batchOf('pass');
    expect.soft(passed.status).toBe('approved');
    const snapshots = Object.fromEntries(passed.line_items.map((l) => [l.internal_reference,
      [l.payment_snapshot.stage, l.payment_snapshot.destination_status_at_snapshot]]));
    expect.soft(snapshots).toEqual({
      plain: ['approve', 'approved'], revertedSame: ['submit', 'approved'], approvedLater: ['approve', 'approved'],
    });
    const history = await api.get('/v1/payout-platform/batch/audit-log/get-history', { params: { batch_uuid: batches.pass } });
    const entries = (await history.json()).result.audit_log;
    // Capture only the action and user-visible summary to diagnose the preserved-snapshot audit.
    facts.push({ preservedAudit: entries.map(({ action_type, summary }) => ({ action_type, summary })) });
    expect.soft(entries.filter((e) => e.action_type === 'payment_snapshot_preserved_at_approve' || e.action_type === 'Payment Details Kept At Approval' || e.summary?.includes('Payment Details Kept At Approval'))).toHaveLength(1);

    // TC13: an edit after the approve changes neither the batch nor the snapshot.
    await edit('plain', 54);
    const afterEdit = await batchOf('pass');
    expect.soft(afterEdit.status).toBe('approved');
    const credentialsOf = (batch) => batch.line_items.find((l) => l.internal_reference === 'plain').payment_snapshot.credentials;
    expect.soft(credentialsOf(afterEdit)).toEqual(credentialsOf(passed));

    // TC10: details changed and approved after the submit.
    const drifted = await approve('drift');
    expect.soft([drifted.http, drifted.subCode]).toEqual([400, 'batch_payment_data_changed']);
    // PR #4169 explicitly removed force bypass: drift must be returned and resubmitted.
    const forced = await approve('drift', force);
    expect.soft([forced.http, forced.subCode]).toEqual([400, 'batch_payment_data_changed']);
    expect.soft((await batchOf('drift')).status).toBe('submitted');
  } finally {
    const cleanup = async (route, data) => {
      const response = await api.post(`/v1/payout-platform/${route}`, { data });
      facts.push({ cleanup: route, http: response.status() });
    };
    for (const key of Object.keys(batches)) {
      const batch = await batchOf(key);
      if (batch.status === 'approved') await cleanup('batch/status/scheduled-cancel', { batch_uuid: batches[key] });
      await cleanup('batch/status/return-for-edit', { batch_uuid: batches[key], reason: 'SO-3772 cleanup' });
      // Lines go first: a recipient of a deleted batch cannot be archived (SO-5523).
      for (const line of (await batchOf(key)).line_items || []) {
        await cleanup('batch/line/delete', { batch_uuid: batches[key], line_uuid: line.line_uuid, reason: 'SO-3772 cleanup' });
      }
      await cleanup('batch/status/mark-deleted', { batch_uuid: batches[key] });
    }
    for (const { beneficiary, destination } of Object.values(recipients)) {
      if (destination) await cleanup('beneficiary/destination/delete-destination', { destination_uuid: destination, reason: 'SO-3772 cleanup' });
      await cleanup('beneficiary/archive', { beneficiary_uuid: beneficiary, is_archived: true });
    }
    if (process.env.SO3772_EVIDENCE_DIR) {
      fs.writeFileSync(path.join(process.env.SO3772_EVIDENCE_DIR, 'approve_gate_facts.json'), JSON.stringify(facts, null, 2));
    }
  }
});
