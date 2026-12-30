// WAIT_FOR_MERGE_TO_REGRESS_SO-3774
// SO-3774: a destination used by batches awaiting approval can be deleted. Each line that froze exactly the
// approved details moves onto its own one-time copy and stays payable; any other line stays on the deleted
// destination and holds the approve. Draft batches are only reported.
//
// Nothing is approved here unless ALLOW_SCHEDULED_APPROVE=true; then the only approved batch is scheduled 30 days
// ahead and its schedule is cancelled in the same test. ALLOW_IMMEDIATE_APPROVE=true pays R1 x 2 through a mock provider. Data is named qa-SO-3774-…, batches are cancelled at the end.
const { randomInt, randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const DELETE = '/v1/payout-platform/beneficiary/destination/delete-destination';
const PREVIEW = `${DELETE}-preview`;
const LINE = '/v1/payout-platform/batch/line/';

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const newAccount = () => `62${randomInt(100_000_000, 999_999_999)}`;

async function okJson(response, label) {
  await expect(response, label).toBeOK();
  return response.json();
}

async function expectRefused(response, code, label) {
  const body = await response.json();
  expect(response.ok(), `${label}: must be refused`).toBe(false);
  expect(response.status(), `${label}: a refusal, not a server fault`).toBeLessThan(500);
  expect(body.error?.code, `${label}: error code; ${body.error?.detail || ''}`).toBe(code);
}

function findDeep(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  if (typeof value[key] === 'string' && value[key]) return value[key];
  for (const child of Object.values(value)) {
    const found = findDeep(child, key);
    if (found) return found;
  }
  return undefined;
}

test.describe('SO-3774 delete of a destination used by batches', () => {
  test.skip(process.env.RUN_SO3774_DELETE_DESTINATION !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3774: lives only in the epic branch of SO-2705. Set RUN_SO3774_DELETE_DESTINATION=true and ALLOW_MUTATING_BATCH_TESTS=true.');

  let request;
  let api;
  let runId;
  let batches;

  const remove = (uuid, reason = 'qa-SO-3774 autotest') => api.post(DELETE, { data: { destination_uuid: uuid, reason } });
  const preview = (uuid) => api.get(PREVIEW, { params: { destination_uuid: uuid } });

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    // Asked without a token, before any login: a stand without the epic answers route_not_found
    const probe = await (await request.get(PREVIEW)).json();
    test.skip(probe.error?.sub_code === 'route_not_found', 'SO-3774 is not deployed on this stand');
    api = new PayoutApiClient(request);
    // Reuse a verified, organisation-scoped token for a sequential regression run.
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({
      email: env('PLATFORM_USER_EMAIL'), password: env('PLATFORM_USER_PASSWORD'), otpCode: emailOtp(),
    });
    if (!process.env.PLATFORM_ACCESS_TOKEN && process.env.SOLMATE_ORGANISATION_UUID) {
      const switched = await okJson(await api.post('/v1/payout-platform/auth/switch-organisation', {
        data: { organisation_uuid: process.env.SOLMATE_ORGANISATION_UUID },
      }), 'switch organisation');
      api.accessToken = switched.result.access_token;
      api.refreshToken = switched.result.refresh_token;
    }
    const me = await okJson(await api.get('/v1/payout-platform/settings/me'), 'settings/me');
    const features = (me.result.user.enabled_features || []).map((feature) => feature.code);
    test.skip(!features.includes('editable_destination'), 'editable_destination is off: no copies are made');
  });

  test.beforeEach(() => {
    runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    batches = [];
  });

  test.afterEach(async () => {
    for (const batchUuid of batches) {
      const response = await api.cancelBatch({ batch_uuid: batchUuid, reason: 'qa-SO-3774 cleanup' });
      expect.soft(response.ok(), `cleanup: cancel batch ${batchUuid}`).toBe(true);
    }
  });

  test.afterAll(async () => { await request?.dispose(); });

  const details = async (uuid) => (await okJson(await api.get('/v1/payout-platform/beneficiary/get-details', {
    params: { beneficiary_uuid: uuid },
  }), 'beneficiary')).result.beneficiary.beneficiary;

  async function approveBeneficiary(uuid) {
    const beneficiary = await details(uuid);
    await okJson(await api.post('/v1/payout-platform/beneficiary/approve', { data: {
      beneficiary_uuid: uuid, updated_at: beneficiary.updated_at,
      document_uuid_list: [], // This fixture has no documents.
      destinations: beneficiary.destinations.filter((item) => item.status === 'pending')
        .map(({ destination_uuid, updated_at }) => ({ destination_uuid, updated_at })),
    } }), 'approve beneficiary');
  }

  async function createDestination(suffix, { approved = true } = {}) {
    const name = `qa-SO-3774-${runId}-${suffix}`;
    const created = await okJson(await api.createBeneficiary({ display_name: name, creator_comment: 'SO-3774 autotest' }), 'beneficiary');
    const beneficiaryUuid = findDeep(created.result, 'beneficiary_uuid');
    const account = newAccount();
    const destination = await okJson(await api.createBeneficiaryDestination({
      beneficiary_uuid: beneficiaryUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: account,
    }), 'destination');
    if (approved) await approveBeneficiary(beneficiaryUuid);
    return { uuid: findDeep(destination.result, 'destination_uuid'), beneficiaryUuid, name, account };
  }

  async function batchWith(name, lines, { submit = true, scheduledAt } = {}) {
    const full = `qa-SO-3774-${runId}-${name}`;
    const created = await okJson(await api.createBatch({
      name: full, client_batch_reference: full, ...(scheduledAt ? { scheduled_at_sast: scheduledAt } : {}),
    }), 'create batch');
    const batchUuid = created.result.batch.batch_uuid;
    batches.push(batchUuid);
    for (const [reference, destination, amount] of lines) {
      await okJson(await api.addBatchDraftLine({
        batch_uuid: batchUuid, destination_uuid: destination.uuid, amount, reference,
      }), `line ${reference}`);
    }
    if (submit) await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: false }), 'submit');
    return batchUuid;
  }

  const getBatch = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch;
  const linesOf = async (uuid) => Object.fromEntries(
    ((await getBatch(uuid)).line_items || []).map((item) => [item.reference, item]));

  test('SO3774-001: submitted, returned and draft batches; the copy belongs to one line', async () => {
    const a = await createDestination('A');
    const b = await createDestination('B');
    const submitted = await batchWith('sub', [['A1', a, '1.00'], ['A2', a, '2.00'], ['B1', b, '3.00']]);
    const returned = await batchWith('ret', [['C1', a, '4.00']]);
    await okJson(await api.returnBatchForEdit({ batch_uuid: returned, reason: 'qa-SO-3774' }), 'return');
    const draft = await batchWith('draft', [['E1', a, '5.00']], { submit: false });
    const before = { ...(await linesOf(submitted)), ...(await linesOf(returned)) };
    const totalBefore = (await getBatch(submitted)).grand_total;

    for (const reason of ['', '   ']) await expectRefused(await remove(a.uuid, reason), 'should_not_be_empty', 'empty reason');
    for (const reason of ['ab', 'x'.repeat(501)]) await expectRefused(await remove(a.uuid, reason), 'invalid_value', 'reason length');

    const seen = (await okJson(await preview(a.uuid), 'preview')).result;
    expect(Object.fromEntries(seen.affected_batches.map((item) => [item.batch_uuid, item.moved_line_count])))
      .toEqual({ [submitted]: 2, [returned]: 1 });

    const result = (await okJson(await remove(a.uuid), 'delete')).result;
    expect(result.destination.status).toBe('deleted');
    expect(result.draft_batches).toEqual([expect.objectContaining({ batch_uuid: draft, draft_line_count: 1 })]);
    expect(result.affected_batches.flatMap((item) => item.lines_left_on_deleted)).toEqual([]);

    const after = { ...(await linesOf(submitted)), ...(await linesOf(returned)) };
    for (const ref of ['A1', 'A2', 'C1']) {
      const { destination } = after[ref];
      expect(destination.status, ref).toBe('one_time');
      expect(destination.catalog_destination_uuid, ref).toBe(a.uuid);
      expect(destination.bank_account_number, ref).toBe(a.account);
      expect(destination.beneficiary.beneficiary_uuid, ref).toBe(a.beneficiaryUuid);
      expect(after[ref].payment_snapshot, ref).toEqual(before[ref].payment_snapshot);
      expect(after[ref].catalog_diff, ref).toMatchObject({ catalog_data_status: 'deleted', approve_blocked: false });
    }
    expect(new Set(['A1', 'A2', 'C1'].map((ref) => after[ref].destination.destination_uuid)).size).toBe(3);
    expect(after.B1.destination.destination_uuid).toBe(b.uuid);
    expect((await getBatch(submitted)).status).toBe('submitted');
    expect((await getBatch(submitted)).grand_total).toBe(totalBefore);
    expect((await details(a.beneficiaryUuid)).destinations || []).toEqual([]);

    const history = (await okJson(await api.get('/v1/payout-platform/beneficiary/change-history', {
      params: { beneficiary_uuid: a.beneficiaryUuid },
    }), 'history')).result.audit_log.filter((entry) => entry.action_type === 'Destination Deleted');
    expect(history).toHaveLength(1);
    expect(history[0].summary).toContain('2 batch(es) awaiting approval affected, 3 line(s) moved');
    expect(history[0].details.reason).toBe('qa-SO-3774 autotest');

    await test.step('Draft: submit is refused until the line gets another destination', async () => {
      const refused = await okJson(await api.submitBatch({ batch_uuid: draft, force_submit: false }), 'submit draft');
      expect(refused.result.submit_status).toBe('error');
      expect(refused.result.batch.status).toBe('draft');
      const [line] = (await getBatch(draft)).draft_line_items;
      await okJson(await api.post('/v1/payout-platform/batch/draft-line/update', {
        data: { line_uuid: line.line_uuid, destination_uuid: b.uuid, amount: '5.00', reference: 'E1' },
      }), 'repoint draft line');
      const accepted = await okJson(await api.submitBatch({ batch_uuid: draft, force_submit: false }), 'submit draft');
      expect(accepted.result.submit_status).toBe('success');
    });

    await test.step('A copy is neither taken by another line, nor deleted, approved or edited', async () => {
      const copy = after.C1.destination;
      const add = { batch_uuid: returned, destination_uuid: copy.destination_uuid, amount: '1.00', reference: 'X' };
      await expectRefused(await api.post(`${LINE}add`, { data: add }), 'not_allowed', 'line/add');
      // A returned batch is not a draft: this endpoint must reject it at the status gate.
      await expectRefused(await api.addBatchDraftLine(add), 'not_allowed', 'draft-line/add on returned batch');
      // Separately exercise the actual copy restriction on a valid draft, rather than relying on the status gate.
      const guardDraft = await batchWith('copy-guard-draft', [['GUARD', b, '1.00']], { submit: false });
      // Current API classifies a forbidden frozen-copy use as not_allowed, not an invalid value.
      await expectRefused(await api.addBatchDraftLine({ ...add, batch_uuid: guardDraft }), 'not_allowed', 'draft-line/add copy on draft');
      expect((await getBatch(guardDraft)).draft_line_items.map((line) => line.reference)).toEqual(['GUARD']);
      await expectRefused(await remove(copy.destination_uuid), 'not_allowed', 'delete the copy');
      await expectRefused(await api.changeBeneficiaryDestinationStatus({
        destination_uuid: copy.destination_uuid, status: 'approved', updated_at: copy.updated_at,
      }), 'not_allowed', 'approve the copy');
      await expectRefused(await api.updateBatchLine({
        line_uuid: after.C1.line_uuid, amount: '4.00', reference: 'C1',
        one_time_beneficiary: {
          is_one_time: true, beneficiary: { display_name: `${a.name}-renamed` },
          destination: { rail: 'eft', bank_identifier: 'fnb', bank_account_number: newAccount() },
        },
      }), 'not_allowed', 'rename through the line');
      expect((await details(a.beneficiaryUuid)).display_name).toBe(a.name);
      await okJson(await api.updateBatchLine({
        line_uuid: after.C1.line_uuid, destination_uuid: b.uuid, amount: '4.00', reference: 'C1',
      }), 'repoint');
      await expectRefused(await api.post(`${LINE}add`, { data: add }), 'not_allowed', 'orphaned copy');
    });
  });

  test('SO3774-002: details nobody approved, or other than the line froze, get no copy', async () => {
    const pending = await createDestination('P', { approved: false });
    const edited = await createDestination('D');
    const pendingBatch = await batchWith('pending', [['P1', pending, '1.00']]);
    const editedBatch = await batchWith('edited', [['D1', edited, '1.00']]);
    await okJson(await api.updateBeneficiaryDestination({
      destination_uuid: edited.uuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: newAccount(),
    }), 'edit');
    await approveBeneficiary(edited.beneficiaryUuid);
    for (const [destination, batchUuid, ref, reason] of [
      [pending, pendingBatch, 'P1', 'not_approved'], [edited, editedBatch, 'D1', 'snapshot_differs'],
    ]) {
      const result = (await okJson(await remove(destination.uuid), `delete ${ref}`)).result;
      expect(result.affected_batches[0].lines, ref).toEqual([]);
      expect(result.affected_batches[0].lines_left_on_deleted.map((item) => item.reason), ref).toEqual([reason]);
      const line = (await linesOf(batchUuid))[ref];
      expect(line.destination.status, ref).toBe('deleted');
      expect(line.catalog_diff.approve_blocked, ref).toBe(true);
    }
  });

  test('SO3774-003: parallel deletions, deletion against submit', async () => {
    const a = await createDestination('A');
    const batchUuid = await batchWith('twice', [['A1', a, '1.00'], ['A2', a, '2.00']]);
    const responses = await Promise.all([remove(a.uuid), remove(a.uuid), remove(a.uuid)]);
    expect(responses.filter((item) => item.ok())).toHaveLength(1);
    for (const item of responses.filter((response) => !response.ok())) await expectRefused(item, 'not_allowed', 'repeat');
    expect(new Set(Object.values(await linesOf(batchUuid)).map((line) => line.destination.destination_uuid)).size).toBe(2);

    for (const delay of [0, 25, 60]) {
      const target = await createDestination(`race${delay}`);
      const draft = await batchWith(`race${delay}`, [['R', target, '1.00']], { submit: false });
      const [submit, deleted] = await Promise.all([
        api.submitBatch({ batch_uuid: draft, force_submit: false }),
        new Promise((resolve) => { setTimeout(resolve, delay); }).then(() => remove(target.uuid)),
      ]);
      for (const item of [submit, deleted]) expect(item.status(), await item.text()).toBeLessThan(500);
      const batch = await getBatch(draft);
      if (batch.status === 'submitted') {
        // Never a submitted line on a deleted destination
        expect(batch.line_items[0].destination.status).toBe(deleted.ok() ? 'one_time' : 'approved');
      } else {
        expect(batch.status).toBe('draft');
        expect(deleted.ok()).toBe(true);
      }
    }
  });

  test('SO3774-004: a one-time destination in use, unknown destination, no token', async () => {
    const batchUuid = await batchWith('onetime', [], { submit: false });
    await okJson(await api.addBatchDraftLine({
      batch_uuid: batchUuid, amount: '1.00', reference: 'T1',
      beneficiary: {
        is_one_time: true, beneficiary: { display_name: `qa-SO-3774-${runId}-onetime` },
        destination: { rail: 'eft', bank_identifier: 'fnb', bank_account_number: newAccount() },
      },
    }), 'one-time line');
    await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: false }), 'submit');
    await expectRefused(await remove((await linesOf(batchUuid)).T1.destination.destination_uuid), 'not_allowed', 'one-time in use');
    await expectRefused(await remove(randomUUID()), 'not_found', 'unknown');
    expect((await request.post(DELETE, { data: { destination_uuid: randomUUID(), reason: 'abc' } })).status()).toBe(401);
  });

  test('SO3774-005: an approved batch refuses the deletion, a copy passes the approve', async () => {
    test.skip(process.env.ALLOW_SCHEDULED_APPROVE !== 'true' || !process.env.PLATFORM_PHONE_OTP,
      'Set ALLOW_SCHEDULED_APPROVE=true and PLATFORM_PHONE_OTP: the batch is approved with a date 30 days ahead.');
    const scheduledAt = `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;
    const moved = await createDestination('M');
    const held = await createDestination('H');
    const batchUuid = await batchWith('approve', [['M1', moved, '1.00'], ['H1', held, '1.00']], { scheduledAt });
    await okJson(await remove(moved.uuid), 'delete before approve');
    const before = await linesOf(batchUuid);
    expect((await getBatch(batchUuid)).scheduled_at_sast, 'never approve without a future date').toBe(scheduledAt);
    await okJson(await api.requestBatchApprovalOtp({ batch_uuid: batchUuid }), 'otp');
    try {
      const approved = await okJson(await api.approveBatch({
        batch_uuid: batchUuid, force_approve: false, phone_otp: process.env.PLATFORM_PHONE_OTP, email_otp: emailOtp(),
      }), 'approve');
      expect(approved.result.approve_status).toBe('success');
      const line = (await linesOf(batchUuid)).M1;
      expect(line.payment_snapshot.credentials).toEqual(before.M1.payment_snapshot.credentials);
      expect(line.destination.catalog_destination_uuid).toBe(moved.uuid);
      expect((await okJson(await preview(held.uuid), 'preview')).result.blocking_batches.map((item) => item.batch_uuid)).toEqual([batchUuid]);
      await expectRefused(await remove(held.uuid), 'not_allowed', 'delete under an approved batch');
    } finally {
      await okJson(await api.cancelScheduledBatch({ batch_uuid: batchUuid, reason: 'qa-SO-3774 cleanup' }), 'cancel schedule');
    }
    const result = (await okJson(await remove(held.uuid), 'delete after the schedule is cancelled')).result;
    expect(result.affected_batches[0].lines).toHaveLength(1);
  });

  test('SO3774-006: a line on a copy is paid with the original details and stays in the export', async () => {
    test.skip(process.env.ALLOW_IMMEDIATE_APPROVE !== 'true' || !process.env.PLATFORM_PHONE_OTP,
      'Set ALLOW_IMMEDIATE_APPROVE=true and PLATFORM_PHONE_OTP only where the payment provider is a mock: R1 x 2 is paid.');
    test.setTimeout(20 * 60_000);
    const moved = await createDestination('M');
    const control = await createDestination('K');
    const batchUuid = await batchWith('pay', [['M1', moved, '1.00'], ['K1', control, '1.00']]);
    const before = await linesOf(batchUuid);
    await okJson(await remove(moved.uuid), 'delete before approve');
    await okJson(await api.requestBatchApprovalOtp({ batch_uuid: batchUuid }), 'otp');
    const approved = await okJson(await api.approveBatch({
      batch_uuid: batchUuid, force_approve: false, phone_otp: process.env.PLATFORM_PHONE_OTP, email_otp: emailOtp(),
    }), 'approve');
    expect(approved.result.approve_status).toBe('success');
    batches.splice(batches.indexOf(batchUuid), 1); // a paid batch cannot be cancelled
    await expect.poll(async () => (await getBatch(batchUuid)).status, { timeout: 10 * 60_000, intervals: [5_000] })
      .toBe('completed_success');

    // Executed lines must survive the deletion of their destinations
    await okJson(await remove(control.uuid), 'delete after the payment');
    const after = await linesOf(batchUuid);
    for (const ref of ['M1', 'K1']) {
      expect(after[ref], ref).toMatchObject({
        status: 'success', operation_type: 'eft_withdraw', amount: before[ref].amount, fee_amount: before[ref].fee_amount,
      });
      expect(after[ref].payment_snapshot.credentials, ref).toEqual(before[ref].payment_snapshot.credentials);
      expect(after[ref].payment_snapshot.beneficiary_name, ref).toBe(before[ref].payment_snapshot.beneficiary_name);
    }
    expect(after.M1.destination.catalog_destination_uuid).toBe(moved.uuid);

    // The export is filtered by the SAST date of the payment; take the neighbours in case the run crosses midnight
    const day = (shift) => new Date(Date.now() + 2 * 3600_000 + shift * 86_400_000).toISOString().slice(0, 10);
    const response = await api.post('/v1/payout-platform/batch/export-successful-lines', {
      data: { date_from: day(-1), date_to: day(0), format: 'csv' },
    });
    expect(response.ok(), 'export').toBe(true);
    const rows = (await response.text()).split(/\r?\n/);
    for (const [ref, destination] of [['M1', moved], ['K1', control]]) {
      const row = rows.find((item) => item.includes(after[ref].line_uuid));
      expect(row, `export row ${ref}`).toBeTruthy();
      expect(row).toContain(destination.name);
      expect(row).toContain('success');
    }
  });
});
