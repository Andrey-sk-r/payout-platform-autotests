// WAIT_FOR_MERGE_TO_REGRESS_SO-3817
// SO-3817: batches affected by a destination. The repository method has no endpoint of its own: it is read through
// delete-destination-preview and delete-destination. Submitted + returned + draft batches of one destination are
// covered by SO3774-001. Nothing is approved. Data is named qa-SO-3817-… and is deleted at the end.
const { randomInt, randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const DELETE = '/v1/payout-platform/beneficiary/destination/delete-destination';
const PREVIEW = `${DELETE}-preview`;
const BATCH_COUNT = 35;
const DESTINATION_COUNT = 40;

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const newAccount = () => `62${randomInt(100_000_000, 999_999_999)}`;

// The status goes into the message, not the response: a failed toBeOK() prints the request headers
async function okJson(response, label) {
  expect(response.status(), label).toBe(200);
  return response.json();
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

test.describe('SO-3817 batches affected by a destination', () => {
  test.skip(process.env.RUN_SO3817_AFFECTED_BATCHES !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3817: lives only in the epic branch of SO-2705. Set RUN_SO3817_AFFECTED_BATCHES=true and ALLOW_MUTATING_BATCH_TESTS=true.');

  let request;
  let api;
  let runId;
  let batches;
  let beneficiaries;

  const post = async (path, data, label) => okJson(await api.post(`/v1/payout-platform/${path}`, { data }), label || path);
  const preview = (uuid) => api.get(PREVIEW, { params: { destination_uuid: uuid } });
  const affected = async (uuid) => (await okJson(await preview(uuid), 'preview')).result;
  const uuids = (list) => list.map((item) => item.batch_uuid).sort();
  const getBatch = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch;
  const details = async (uuid) => (await okJson(await api.get('/v1/payout-platform/beneficiary/get-details', {
    params: { beneficiary_uuid: uuid },
  }), 'beneficiary')).result.beneficiary.beneficiary;

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    // Asked without a token, before any login: a stand without the epic answers route_not_found
    const probe = await (await request.get(PREVIEW)).json();
    test.skip(probe.error?.sub_code === 'route_not_found', 'SO-3817 is not deployed on this stand');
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
    test.skip(!features.includes('editable_destination'), 'editable_destination is off');
  });

  test.beforeEach(() => {
    runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    batches = [];
    beneficiaries = [];
  });

  // Lines go before the batch: a line left in a deleted batch keeps the beneficiary from the archive (SO-5523)
  test.afterEach(async () => {
    const errors = [];
    const step = async (action) => { try { await action(); } catch (error) { errors.push(error.message.split('\n')[0]); } };
    for (const uuid of batches) {
      await step(async () => {
        const batch = await getBatch(uuid);
        if (batch.deleted_at || batch.status === 'cancelled') return;
        if (batch.status === 'submitted') await post('batch/status/return-for-edit', { batch_uuid: uuid, reason: 'qa-SO-3817' });
        for (const line of batch.line_items || []) await post('batch/line/delete', { line_uuid: line.line_uuid, reason: 'qa-SO-3817' });
        await post('batch/status/mark-deleted', { batch_uuid: uuid, reason: 'qa-SO-3817' });
      });
    }
    for (const { uuid, archive } of beneficiaries) {
      await step(async () => {
        for (const item of (await details(uuid)).destinations || []) {
          await post('beneficiary/destination/delete-destination', { destination_uuid: item.destination_uuid, reason: 'qa-SO-3817' });
        }
        if (archive) await post('beneficiary/archive', { beneficiary_uuid: uuid, reason: 'qa-SO-3817' });
      });
    }
    expect.soft(errors, 'cleanup').toEqual([]);
  });

  test.afterAll(async () => { await request?.dispose(); });

  async function createDestinations(suffix, count, { archive = true } = {}) {
    const created = await post('beneficiary/create', { display_name: `qa-SO-3817-${runId}-${suffix}`, creator_comment: 'SO-3817 autotest' });
    const beneficiaryUuid = findDeep(created.result, 'beneficiary_uuid');
    beneficiaries.push({ uuid: beneficiaryUuid, archive });
    const list = [];
    for (let index = 0; index < count; index += 1) {
      const destination = await post('beneficiary/create-destination', {
        beneficiary_uuid: beneficiaryUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: newAccount(),
      });
      list.push(findDeep(destination.result, 'destination_uuid'));
    }
    const beneficiary = await details(beneficiaryUuid);
    await post('beneficiary/approve', {
      beneficiary_uuid: beneficiaryUuid, updated_at: beneficiary.updated_at,
      document_uuid_list: [], // This fixture has no documents.
      destinations: beneficiary.destinations.map(({ destination_uuid, updated_at }) => ({ destination_uuid, updated_at })),
    });
    return list;
  }

  async function submitted(name, lines) {
    const full = `qa-SO-3817-${runId}-${name}`;
    const created = await okJson(await api.createBatch({ name: full, client_batch_reference: full }), 'create batch');
    const batchUuid = created.result.batch.batch_uuid;
    batches.push(batchUuid);
    for (const [reference, destinationUuid] of lines) {
      await okJson(await api.addBatchDraftLine({
        batch_uuid: batchUuid, destination_uuid: destinationUuid, amount: '1.00', reference,
      }), `line ${reference}`);
    }
    const result = await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: false }), 'submit');
    expect(result.result.submit_status).toBe('success');
    return batchUuid;
  }

  test('SO3817-001: a deleted, a cancelled and an unrelated batch are left out, a batch with two lines comes once', async () => {
    const [target, other, unused] = await createDestinations('A', 3, { archive: false });
    const twice = await submitted('twice', [['T1', target], ['T2', target], ['T3', other]]);
    const deleted = await submitted('deleted', [['D1', target]]);
    const cancelled = await submitted('cancelled', [['C1', target]]);
    await submitted('unrelated', [['U1', other]]);

    expect(uuids((await affected(target)).affected_batches)).toEqual([twice, deleted, cancelled].sort());

    // The deleted batch keeps its status and its queued line: only deleted_at tells it apart
    await post('batch/status/return-for-edit', { batch_uuid: deleted, reason: 'qa-SO-3817' });
    await post('batch/status/mark-deleted', { batch_uuid: deleted, reason: 'qa-SO-3817' });
    const gone = await getBatch(deleted);
    expect([gone.status, gone.line_items[0].status]).toEqual(['returned_for_edit', 'queued']);
    await post('batch/status/cancel', { batch_uuid: cancelled, reason: 'qa-SO-3817' });

    const seen = await affected(target);
    expect(seen.affected_batches.map((item) => [item.batch_uuid, item.moved_line_count])).toEqual([[twice, 2]]);
    expect(await affected(unused)).toMatchObject({ affected_batches: [], blocking_batches: [], draft_batches: [] });

    const result = (await post('beneficiary/destination/delete-destination', { destination_uuid: target, reason: 'qa-SO-3817' })).result;
    expect(result.affected_batches.map((item) => [item.batch_uuid, item.lines.length])).toEqual([[twice, 2]]);
  });

  test(`SO3817-002: ${BATCH_COUNT} batches on one destination are all returned, each once`, async () => {
    // The task asks for a limit, the code has none. A deletion needs every batch: a silent cut would lose lines.
    const [target] = await createDestinations('L', 1);
    const created = [];
    for (let index = 0; index < BATCH_COUNT; index += 1) created.push(await submitted(`L${index}`, [['L', target]]));
    expect(uuids((await affected(target)).affected_batches)).toEqual(created.sort());
  });

  test(`SO3817-003: ${DESTINATION_COUNT} destinations of one batch: each line gets the state of its own destination`, async () => {
    const list = await createDestinations('B', DESTINATION_COUNT);
    const batchUuid = await submitted('bulk', list.flatMap((uuid, index) => [[`a${index}`, uuid], [`b${index}`, uuid]]));
    const account = newAccount();
    await okJson(await api.updateBeneficiaryDestination({
      destination_uuid: list[0], rail: 'eft', bank_identifier: 'fnb', bank_account_number: account,
    }), 'edit');
    await post('beneficiary/destination/delete-destination', { destination_uuid: list[1], reason: 'qa-SO-3817' });

    const lines = (await getBatch(batchUuid)).line_items;
    expect(lines).toHaveLength(DESTINATION_COUNT * 2);
    for (const line of lines) {
      const index = Number(line.reference.slice(1));
      const expected = [
        { catalog_changed: true, catalog_data_status: 'pending', approve_blocked: true },
        { catalog_changed: false, catalog_data_status: 'deleted', approve_blocked: false },
      ][index] || { catalog_changed: false, catalog_data_status: 'unchanged', approve_blocked: false };
      expect(line.catalog_diff, line.reference).toMatchObject(expected);
      if (index === 0) expect(JSON.stringify(line.catalog_diff)).toContain(account);
    }
  });

  test('SO3817-004: an unknown destination and one of another organisation are not found', async () => {
    const foreign = process.env.FOREIGN_DESTINATION_UUID;
    for (const uuid of [randomUUID(), ...(foreign ? [foreign] : [])]) {
      const response = await preview(uuid);
      expect(response.ok()).toBe(false);
      expect((await response.json()).error?.code).toBe('not_found');
    }
  });
});
