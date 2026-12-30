// WAIT FOR MERGE: SO-3822 — a checker holds back one line of an authorised batch, and an edit of approved
// details keeps the previous ones in the audit. The code is in the epic branch SO-2705. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3822 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3822: the epic SO-2705 is not in master yet (README.md)');
test.describe.configure({ mode: 'serial' });

const P = '/v1/payout-platform';
const STAMP = Date.now().toString().slice(-7);
const REASON = 'qa-SO-3822';
const batches = [];
const destinations = [];
let api;
let count = 0;

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const post = async (path, data) => {
  const response = await api.post(`${P}/${path}`, { data });
  return { status: response.status(), body: await response.json() };
};
const ok = async (path, data) => {
  const { status, body } = await post(path, data);
  expect(status, `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
  return body.result;
};
const refused = async (path, data, error) => {
  const { status, body } = await post(path, data);
  expect.soft(status, `${path} ${JSON.stringify(data).slice(0, 120)}`).toBe(400);
  expect.soft(body.error, path).toMatchObject(error);
};
const get = async (path, params) => {
  const response = await api.get(`${P}/${path}`, { params });
  expect(response.status(), path).toBe(200);
  return (await response.json()).result;
};
const block = (line, reason = REASON) => ['batch/line/block', { line_uuid: line, reason }];
const unblock = (line) => ['batch/line/unblock', { line_uuid: line }];
const bank = () => ({
  rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: String(Number(`62${STAMP}00`) + count++),
});
const read = async (uuid) => (await get('batch/get-by-uuid', { batch_uuid: uuid, include_items: true })).batch;
const linesOf = async (uuid) => Object.fromEntries((await read(uuid)).line_items.map((line) => [line.reference, line]));
const history = async (uuid) => (await get('batch/audit-log/get-history', { batch_uuid: uuid, limit: 100 })).audit_log;
const state = async (uuid) => ({ batch: await read(uuid), history: await history(uuid) });

async function payee(label) {
  const name = `qa-SO-3822-${label}-${STAMP}`;
  const { beneficiary } = await ok('beneficiary/create', { display_name: name, creator_comment: REASON });
  const details = bank();
  const { destination: d } = await ok('beneficiary/create-destination', { beneficiary_uuid: beneficiary.beneficiary_uuid, ...details });
  destinations.push(d.destination_uuid);
  await ok('beneficiary/destination-change-status', { destination_uuid: d.destination_uuid, status: 'approved', updated_at: d.updated_at });
  return { name, beneficiary: beneficiary.beneficiary_uuid, destination: d.destination_uuid, details };
}

async function submitted(label, payees, scheduledAt) {
  // Use only characters allowed for the client batch reference.
  const name = `qa-SO-3822-${label.replace(/_/g, '-')}-${STAMP}`;
  const { batch } = await ok('batch/create', {
    name, client_batch_reference: name, ...(scheduledAt ? { scheduled_at_sast: scheduledAt } : {}),
  });
  batches.push(batch.batch_uuid);
  for (const [i, p] of payees.entries()) {
    await ok('batch/draft-line/add', { batch_uuid: batch.batch_uuid, destination_uuid: p.destination, amount: '10.00', reference: `L${i + 1}` });
  }
  expect((await ok('batch/status/submit', { batch_uuid: batch.batch_uuid, force_submit: true })).submit_status).toBe('success');
  return batch.batch_uuid;
}

test.beforeAll(async ({ playwright }) => {
  api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok('auth/switch-organisation', { organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID') })).access_token;
});

test.afterAll(async () => {
  if (!api) return;
  for (const uuid of batches) {
    const batch = await read(uuid);
    if (batch.status === 'approved') await post('batch/status/scheduled-cancel', { batch_uuid: uuid, reason: REASON });
    if (batch.status === 'cancelled' || batch.deleted_at) continue;
    await post('batch/status/return-for-edit', { batch_uuid: uuid, reason: REASON });
    for (const line of (await read(uuid)).line_items || []) await post('batch/line/delete', { line_uuid: line.line_uuid, reason: REASON });
    const { status } = await post('batch/status/mark-deleted', { batch_uuid: uuid, reason: REASON });
    expect.soft(status, 'delete batch').toBe(200);
  }
  for (const uuid of destinations) await post('beneficiary/destination/delete-destination', { destination_uuid: uuid, reason: REASON });
});

test('SO3822-001: no block before the approve, a refusal changes nothing', async () => {
  const x = await payee('X');
  const moves = {
    submitted: null,
    returned_for_edit: ['return-for-edit'],
    cancelled: ['cancel'],
    deleted: ['return-for-edit', 'mark-deleted'],
  };
  for (const [label, path] of Object.entries(moves)) {
    const uuid = await submitted(label, [x, x]);
    const line = (await linesOf(uuid)).L1.line_uuid;
    for (const move of path || []) await ok(`batch/status/${move}`, { batch_uuid: uuid, reason: REASON });
    const before = await state(uuid);
    for (const call of [block(line), unblock(line)]) await refused(...call, { code: 'not_allowed' });
    if (label === 'submitted') {
      for (const reason of [undefined, '', '   ']) await refused('batch/line/block', { line_uuid: line, reason }, { code: 'should_not_be_empty', field: 'reason' });
      for (const reason of ['ab', 'x'.repeat(501)]) await refused(...block(line, reason), { code: 'invalid_value', field: 'reason' });
      for (const reason of ['abc', 'x'.repeat(500)]) await refused(...block(line, reason), { code: 'not_allowed' });
      for (const make of [block, unblock]) {
        await refused(...make(''), { code: 'should_not_be_empty', field: 'line_uuid' });
        await refused(...make(uuid), { code: 'not_found' });
      }
    }
    expect(await state(uuid), `${label}: nothing written`).toEqual(before);
  }
});

test('SO3822-002: the audit keeps the details and the name an edit replaced', async () => {
  const y = await payee('Y');
  const details = bank();
  await ok('beneficiary/update-destination', { destination_uuid: y.destination, ...details });
  const renamed = `${y.name}-new`;
  await ok('beneficiary/update', { beneficiary_uuid: y.beneficiary, display_name: renamed, creator_comment: REASON });
  const log = (await get('beneficiary/change-history', { beneficiary_uuid: y.beneficiary, limit: 50 })).audit_log;
  const edits = log.filter((entry) => entry.action_type === 'Destination Updated');
  expect(edits).toHaveLength(1);
  const masked = (d) => ({ ...d, bank_account_number: `****${d.bank_account_number.slice(-4)}` });
  expect(edits[0].metadata.before.destination).toMatchObject({ ...masked(y.details), status: 'approved' });
  expect(edits[0].metadata.after.destination).toMatchObject({ ...masked(details), status: 'pending' });
  const rename = log.find((entry) => entry.action_type === 'Beneficiary Updated');
  expect(rename.metadata.before.beneficiary.display_name).toBe(y.name);
  expect(rename.metadata.after.beneficiary.display_name).toBe(renamed);
});

test('SO3822-003: one line of an approved batch is blocked and unblocked', async () => {
  test.skip(process.env.ALLOW_SCHEDULED_APPROVE !== 'true' || !process.env.PLATFORM_PHONE_OTP,
    'Set ALLOW_SCHEDULED_APPROVE=true and PLATFORM_PHONE_OTP: the batch is approved with a date 30 days ahead.');
  const z = await payee('Z');
  const scheduledAt = `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;
  const uuid = await submitted('approved', [z, z], scheduledAt);
  expect((await read(uuid)).scheduled_at_sast, 'never approve without a future date').toBe(scheduledAt);
  expect((await api.requestBatchApprovalOtp({ batch_uuid: uuid })).ok(), 'request approval codes').toBe(true);
  expect((await ok('batch/approve', {
    batch_uuid: uuid, force_approve: false, phone_otp: process.env.PLATFORM_PHONE_OTP, email_otp: testOtp(),
  })).approve_status).toBe('success');

  const before = await read(uuid);
  const { L1: line, L2: neighbour } = await linesOf(uuid);
  const events = (await history(uuid)).length;
  await ok(...block(line.line_uuid));
  let now = await linesOf(uuid);
  expect(now.L1).toMatchObject({ status: 'blocked', changed_status_reason: REASON, amount: line.amount });
  // The shared destination's derived pending_batches list loses the blocked line only.
  // Every persisted neighbour field and payment snapshot must still be identical.
  let removed = 0;
  function withoutBlockedReference(value) {
    if (Array.isArray(value)) return value.map(withoutBlockedReference);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if (key !== 'pending_batches' || !Array.isArray(item)) return [key, withoutBlockedReference(item)];
      const kept = item.filter(row => row.line_uuid !== line.line_uuid || row.batch_uuid !== uuid);
      removed += item.length - kept.length;
      return [key, kept];
    }));
  }
  const expectedNeighbour = withoutBlockedReference(neighbour);
  expect(removed, 'the shared destination previously referenced the blocked line').toBeGreaterThan(0);
  expect(now.L2, 'neighbour unchanged except derived list').toEqual(expectedNeighbour);
  await refused(...block(line.line_uuid), { code: 'not_allowed' });
  await refused(...unblock(neighbour.line_uuid), { code: 'not_allowed' });
  await ok(...unblock(line.line_uuid));
  await refused(...unblock(line.line_uuid), { code: 'not_allowed' });
  now = await linesOf(uuid);
  expect(now.L1).toMatchObject({ status: 'queued', payment_snapshot: line.payment_snapshot });
  // pending_batches is an unordered collection: ignore only order, not membership or any other fields.
  function sortPending(value) {
    if (Array.isArray(value)) return value.map(sortPending);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'pending_batches' && Array.isArray(item) ? [...item].sort((a,b) => (a.batch_uuid+':'+a.line_uuid).localeCompare(b.batch_uuid+':'+b.line_uuid)) : sortPending(item)]));
  }
  expect(sortPending(now.L2), 'unblock restores exact derived pending_batches membership').toEqual(sortPending(neighbour));
  expect(await history(uuid), 'one entry per change, none per refusal').toHaveLength(events + 2);
  const after = await read(uuid);
  for (const key of ['status', 'total_amount', 'total_fee_amount', 'grand_total', 'scheduled_at_sast']) expect(after[key], key).toBe(before[key]);

  const race = await Promise.all([1, 2, 3, 4].map(() => post(...block(line.line_uuid))));
  expect(race.filter((r) => r.status === 200), 'parallel blocks: one wins').toHaveLength(1);
  const { beneficiary: full } = await get('beneficiary/get-details', { beneficiary_uuid: z.beneficiary });
  const d = full.beneficiary.destinations[0];
  await ok('beneficiary/destination-change-status', { destination_uuid: z.destination, status: 'rejected', updated_at: d.updated_at, reason: REASON });
  await refused(...unblock(line.line_uuid), { code: 'not_allowed' });
  expect((await linesOf(uuid)).L1.status).toBe('blocked');

  await ok('batch/status/scheduled-cancel', { batch_uuid: uuid, reason: REASON });
  expect((await linesOf(uuid)).L1).toMatchObject({ status: 'marked_for_edit', changed_status_reason: `Blocked: ${REASON}` });
});
