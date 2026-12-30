// WAIT_FOR_MERGE_TO_REGRESS_SO-3776
// SO-3776: a maker takes the catalogue's current payment details into a line of a batch returned for
// edit (refresh), or records that the line keeps its own (keep). The unit is "batch + destination":
// every unpaid line of the destination moves together, so a batch never pays one destination under two
// sets of details. Keep writes only the audit.
//
// No approve and no OTP of an approve: nothing is paid. Data is named qa-SO-3776-…, batches are
// cancelled at the end.
const { randomInt, randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const LINE = '/v1/payout-platform/batch/line/';
const REFRESH = `${LINE}refresh-snapshot`;
const KEEP = `${LINE}keep-snapshot`;
const BULK = `${LINE}bulk-refresh-snapshot-in-batch`;
const REFRESHED = 'Payment Details Refreshed';
const KEPT = 'Payment Details Kept';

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
  expect(body.error?.code, `${label}: error code`).toBe(code);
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

const accountOf = (line) => line.payment_snapshot?.credentials?.bank_account_number;
const sorted = (list) => [...list].sort();

test.describe('SO-3776 refresh / keep of the payment snapshot of a batch line', () => {
  test.skip(process.env.RUN_SO3776_SNAPSHOT_REFRESH !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3776: lives only in the epic branch of SO-2705. Set RUN_SO3776_SNAPSHOT_REFRESH=true and ALLOW_MUTATING_BATCH_TESTS=true.');

  let request;
  let api;
  let runId;
  let batches;

  const line = (path, data) => api.post(path, { data });
  const refresh = (lineUuid) => line(REFRESH, { line_uuid: lineUuid });
  const keep = (lineUuid, reason) => line(KEEP, { line_uuid: lineUuid, reason });

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    // Asked without a token, before any login: a stand without the epic answers route_not_found
    const probe = await (await request.post(REFRESH, { data: {} })).json();
    test.skip(probe.error?.sub_code === 'route_not_found', 'SO-3776 is not deployed on this stand');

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
  });

  test.beforeEach(() => {
    runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    batches = [];
  });

  test.afterEach(async () => {
    for (const batchUuid of batches) {
      const response = await api.cancelBatch({ batch_uuid: batchUuid, reason: 'qa-SO-3776 cleanup' });
      expect.soft(response.ok(), `cleanup: cancel batch ${batchUuid}`).toBe(true);
    }
  });

  test.afterAll(async () => { await request?.dispose(); });

  async function createDestination(suffix) {
    const beneficiary = await okJson(await api.createBeneficiary({
      display_name: `qa-SO-3776-${runId}-${suffix}`, creator_comment: 'SO-3776 autotest',
    }), `create beneficiary ${suffix}`);
    const account = newAccount();
    const created = await okJson(await api.createBeneficiaryDestination({
      beneficiary_uuid: findDeep(beneficiary.result, 'beneficiary_uuid'),
      rail: 'eft', bank_identifier: 'fnb', bank_account_number: account,
    }), `create destination ${suffix}`);
    return { uuid: findDeep(created.result, 'destination_uuid'), account };
  }

  async function editInCatalog(destination) {
    const account = newAccount();
    await okJson(await api.updateBeneficiaryDestination({
      destination_uuid: destination.uuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: account,
    }), 'edit destination in the catalogue');
    destination.account = account;
  }

  async function getBatch(batchUuid) {
    return (await api.getBatchByUuid(batchUuid)).result.batch;
  }

  // Lines by their reference, so that a test can name them
  async function getLines(batchUuid) {
    const batch = await getBatch(batchUuid);
    return Object.fromEntries((batch.line_items || []).map((item) => [item.reference, item]));
  }

  async function submittedBatch(name, lines) {
    const created = await okJson(await api.createBatch({
      name: `qa-SO-3776-${runId}-${name}`, client_batch_reference: `qa-SO-3776-${runId}-${name}`,
    }), 'create batch');
    const batchUuid = created.result.batch.batch_uuid;
    batches.push(batchUuid);
    test.info().annotations.push({ type: 'batch_uuid', description: batchUuid });
    for (const [reference, destination, amount] of lines) {
      await okJson(await api.addBatchDraftLine({
        batch_uuid: batchUuid, destination_uuid: destination.uuid, amount, reference,
      }), `add line ${reference}`);
    }
    await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: false }), 'submit batch');
    return batchUuid;
  }

  async function returnForEdit(batchUuid) {
    await okJson(await api.returnBatchForEdit({ batch_uuid: batchUuid, reason: 'qa-SO-3776' }), 'return for edit');
  }

  async function auditOf(batchUuid, lineUuid, actionType) {
    const body = await okJson(await api.get('/v1/payout-platform/batch/audit-log/get-history', {
      params: { batch_uuid: batchUuid, line_uuid: lineUuid, limit: 200 },
    }), 'audit history');
    return body.result.audit_log.filter((entry) => entry.action_type === actionType);
  }

  test('SO3776-001: status gate, keep, refresh of the whole destination group, repeat', async () => {
    const a = await createDestination('A');
    const b = await createDestination('B');
    const batchUuid = await submittedBatch('main', [['A1', a, '10.00'], ['A2', a, '11.00'], ['B1', b, '12.00']]);
    const before = await getLines(batchUuid);
    const oldAccount = a.account;
    expect(Object.values(before).map(accountOf), 'submit froze the details')
      .toEqual(Object.keys(before).map((ref) => (ref === 'B1' ? b.account : a.account)));

    await test.step('Submitted: refresh, keep and bulk are refused, the batch stays submitted', async () => {
      await editInCatalog(a);
      await expectRefused(await refresh(before.A1.line_uuid), 'not_allowed', 'refresh in submitted');
      await expectRefused(await keep(before.A1.line_uuid), 'not_allowed', 'keep in submitted');
      await expectRefused(await line(BULK, { batch_uuid: batchUuid }), 'not_allowed', 'bulk in submitted');
      const batch = await getBatch(batchUuid);
      expect(batch.status).toBe('submitted');
      expect(accountOf((await getLines(batchUuid)).A1)).toBe(oldAccount);
    });

    await returnForEdit(batchUuid);

    await test.step('Return without a choice keeps the old details and shows the difference', async () => {
      const lines = await getLines(batchUuid);
      for (const ref of ['A1', 'A2']) {
        expect(accountOf(lines[ref]), ref).toBe(oldAccount);
        expect(lines[ref].catalog_diff.catalog_changed, ref).toBe(true);
        expect(lines[ref].catalog_diff.catalog_credentials.bank_account_number, ref).toBe(a.account);
      }
      expect(lines.B1.catalog_diff.catalog_changed).toBe(false);
    });

    await test.step('Keep: audit only, on both lines of the destination; nothing on a line changes', async () => {
      await expectRefused(await keep(before.B1.line_uuid), 'not_allowed', 'nothing to keep on B1');
      await expectRefused(await keep(before.A1.line_uuid, 'x'.repeat(501)), 'invalid_value', 'reason of 501');
      const linesBefore = await getLines(batchUuid);
      const kept = await okJson(await keep(before.A1.line_uuid, 'qa keep reason'), 'keep');
      expect(sorted(kept.result.kept_line_uuids)).toEqual(sorted([before.A1.line_uuid, before.A2.line_uuid]));
      const linesAfter = await getLines(batchUuid);
      for (const ref of ['A1', 'A2', 'B1']) {
        expect(linesAfter[ref].payment_snapshot, ref).toEqual(linesBefore[ref].payment_snapshot);
        expect(linesAfter[ref].status, ref).toBe(linesBefore[ref].status);
      }
      for (const ref of ['A1', 'A2']) {
        const entries = await auditOf(batchUuid, before[ref].line_uuid, KEPT);
        expect(entries, `${ref}: one kept record`).toHaveLength(1);
        expect(entries[0].details.reason).toBe('qa keep reason');
      }
    });

    await test.step('Refresh of A1 takes A2 with it, B1 is not touched', async () => {
      const linesBefore = await getLines(batchUuid);
      const totals = await getBatch(batchUuid);
      const result = (await okJson(await refresh(before.A1.line_uuid), 'refresh')).result;
      expect(sorted(result.refreshed_line_uuids)).toEqual(sorted([before.A1.line_uuid, before.A2.line_uuid]));
      const lines = await getLines(batchUuid);
      for (const ref of ['A1', 'A2']) {
        expect(accountOf(lines[ref]), ref).toBe(a.account);
        expect(lines[ref].catalog_diff.catalog_changed, ref).toBe(false);
        for (const field of ['amount', 'fee_amount', 'reference', 'status', 'operation_uuid']) {
          expect(lines[ref][field], `${ref}.${field}`).toEqual(linesBefore[ref][field]);
        }
        expect(await auditOf(batchUuid, before[ref].line_uuid, REFRESHED), `${ref}: one refreshed record`).toHaveLength(1);
      }
      expect(lines.B1.payment_snapshot).toEqual(linesBefore.B1.payment_snapshot);
      const batch = await getBatch(batchUuid);
      expect(batch.status).toBe('returned_for_edit');
      for (const field of ['total_amount', 'total_fee_amount', 'grand_total']) {
        expect(batch[field], field).toBe(totals[field]);
      }
    });

    await test.step('Repeated refresh writes nothing', async () => {
      const result = (await okJson(await refresh(before.A1.line_uuid), 'second refresh')).result;
      expect(result.refreshed_line_uuids).toEqual([]);
      expect(sorted(result.unchanged_line_uuids)).toEqual(sorted([before.A1.line_uuid, before.A2.line_uuid]));
      expect(await auditOf(batchUuid, before.A1.line_uuid, REFRESHED)).toHaveLength(1);
    });
  });

  test('SO3776-002: bulk refresh skips a deleted destination as a whole, single refresh of it is refused', async () => {
    const a = await createDestination('A');
    const b = await createDestination('B');
    const batchUuid = await submittedBatch('bulk', [['A1', a, '10.00'], ['A2', a, '11.00'], ['B1', b, '12.00'], ['B2', b, '13.00']]);
    await returnForEdit(batchUuid);
    const before = await getLines(batchUuid);
    await editInCatalog(a);
    await okJson(await api.deleteBeneficiaryDestination({
      destination_uuid: b.uuid, reason: 'qa-SO-3776 autotest',
    }), 'delete destination B');

    await expectRefused(await refresh(before.B1.line_uuid), 'not_allowed', 'refresh from a deleted destination');

    const result = (await okJson(await line(BULK, { batch_uuid: batchUuid }), 'bulk refresh')).result;
    expect(sorted(result.refreshed_line_uuids)).toEqual(sorted([before.A1.line_uuid, before.A2.line_uuid]));
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].destination_uuid).toBe(b.uuid);
    expect(sorted(result.skipped[0].line_uuids)).toEqual(sorted([before.B1.line_uuid, before.B2.line_uuid]));
    expect(result.skipped[0].reason).toBeTruthy();

    const lines = await getLines(batchUuid);
    expect([accountOf(lines.A1), accountOf(lines.A2)]).toEqual([a.account, a.account]);
    expect(lines.B1.payment_snapshot).toEqual(before.B1.payment_snapshot);
    expect(lines.B2.payment_snapshot).toEqual(before.B2.payment_snapshot);
  });

  test('SO3776-003: parallel refreshes of one destination write each line once', async () => {
    const a = await createDestination('A');
    const batchUuid = await submittedBatch('parallel', [['A1', a, '10.00'], ['A2', a, '11.00']]);
    await returnForEdit(batchUuid);
    const before = await getLines(batchUuid);
    await editInCatalog(a);

    const responses = await Promise.all([
      refresh(before.A1.line_uuid), refresh(before.A2.line_uuid), refresh(before.A1.line_uuid),
      refresh(before.A2.line_uuid), line(BULK, { batch_uuid: batchUuid }),
    ]);
    // A call that does not get the line lock in time is refused; none may fail with a server fault
    for (const response of responses) expect(response.status(), await response.text()).toBeLessThan(500);
    const refreshed = [];
    for (const response of responses.filter((item) => item.ok())) {
      refreshed.push(...(await response.json()).result.refreshed_line_uuids);
    }
    expect(sorted(refreshed), 'each line is written by exactly one call')
      .toEqual(sorted([before.A1.line_uuid, before.A2.line_uuid]));

    const lines = await getLines(batchUuid);
    for (const ref of ['A1', 'A2']) {
      expect(accountOf(lines[ref]), ref).toBe(a.account);
      expect(await auditOf(batchUuid, before[ref].line_uuid, REFRESHED), ref).toHaveLength(1);
    }
  });

  test('SO3776-004: unknown line and batch, empty body, no token', async () => {
    const unknown = randomUUID();
    await expectRefused(await refresh(unknown), 'not_found', 'refresh of an unknown line');
    await expectRefused(await keep(unknown), 'not_found', 'keep of an unknown line');
    await expectRefused(await line(BULK, { batch_uuid: unknown }), 'not_found', 'bulk of an unknown batch');
    for (const path of [REFRESH, KEEP, BULK]) {
      const empty = await line(path, {});
      expect(empty.status(), `${path}: empty body`).toBeGreaterThanOrEqual(400);
      expect(empty.status(), `${path}: empty body`).toBeLessThan(500);
      const anonymous = await request.post(path, { data: { line_uuid: unknown, batch_uuid: unknown } });
      expect(anonymous.status(), `${path}: no token`).toBe(401);
    }
  });
});
