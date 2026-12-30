// WAIT FOR MERGE: SO-3819 — contract of batch/line/refresh-snapshot, keep-snapshot and
// bulk-refresh-snapshot-in-batch: routes, access, validation, another organisation, response fields.
// The code lives in the epic branch SO-2705 (PR 2943), not in master. Nothing is approved here. See README.md.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3819 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3819: the epic SO-2705 is not in master yet (README.md)');

const BASE = '/v1/payout-platform/batch/line';
const REFRESH = `${BASE}/refresh-snapshot`;
const KEEP = `${BASE}/keep-snapshot`;
const BULK = `${BASE}/bulk-refresh-snapshot-in-batch`;
const METHODS = [[REFRESH, 'line_uuid'], [KEEP, 'line_uuid'], [BULK, 'batch_uuid']];
const NOBODY = '00000000-0000-4000-8000-000000003819';
const facts = [];

test.afterAll(() => {
  if (process.env.SO3819_EVIDENCE_DIR) {
    fs.writeFileSync(path.join(process.env.SO3819_EVIDENCE_DIR, `contract_facts_${test.info().workerIndex}.json`),
      JSON.stringify(facts, null, 2));
  }
});

async function record(label, response) {
  const body = await response.json().catch(() => ({}));
  facts.push({
    label,
    http: response.status(),
    route: body.meta?.route,
    error: body.error && {
      code: body.error.code, sub_code: body.error.sub_code, field: body.error.field, detail: body.error.detail,
    },
    result: body.result && {
      batch_status: body.result.batch?.status,
      refreshed: body.result.refreshed_line_uuids,
      unchanged: body.result.unchanged_line_uuids,
      kept: body.result.kept_line_uuids,
      skipped: body.result.skipped,
    },
  });
  return { status: response.status(), body };
}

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

test('SO-3819: the three routes exist and refuse a call without a valid token', async ({ request }) => {
  for (const [route] of METHODS) {
    for (const [label, headers] of [['no token', {}], ['invalid token', { Authorization: 'invalid.token.value' }]]) {
      const { status, body } = await record(`TC1 ${route} ${label}`, await request.post(route, { data: {}, headers }));
      expect.soft(status, `${route}: ${label}`).toBe(401);
      expect.soft(body.meta?.route, `${route}: the route is registered`).toBe(route);
      expect.soft(body.error?.code, `${route}: ${label}`).toBe('auth');
    }
  }
});

// One test with soft checks: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3819: validation, access and response of refresh / keep / bulk refresh', async ({ playwright }) => {
  test.skip(!process.env.PLATFORM_USER_EMAIL || !process.env.PLATFORM_USER_PASSWORD, 'no user of this stand in the env');
  test.setTimeout(180_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const call = async (label, route, data) => record(label, await api.post(route, { data }));
  const ok = async (response, label) => {
    await expect(response, label).toBeOK();
    return response.json();
  };
  const refused = async (label, route, data, code, field) => {
    const { status, body } = await call(label, route, data);
    expect.soft(status, label).toBeGreaterThanOrEqual(400);
    expect.soft(status, label).toBeLessThan(500);
    expect.soft(body.error?.code, label).toBe(code);
    if (field) expect.soft(body.error?.field, label).toBe(field);
    return { status, body };
  };

  for (const [route, field] of METHODS) {
    await refused(`TC2 ${route} no ${field}`, route, {}, 'should_not_be_empty', field);
    await refused(`TC2 ${route} empty ${field}`, route, { [field]: '' }, 'should_not_be_empty', field);
    await refused(`TC3 ${route} unknown uuid`, route, { [field]: NOBODY }, 'not_found');
    await refused(`TC3 ${route} not a uuid`, route, { [field]: 'not-a-uuid' }, 'not_found');
  }
  const { status: longStatus, body: longBody } = await call('TC2 keep reason 501', KEEP, { line_uuid: NOBODY, reason: 'я'.repeat(501) });
  expect.soft(longStatus).toBe(400);
  expect.soft(longBody.error?.field).toBe('reason');
  await refused('TC2 keep reason 500', KEEP, { line_uuid: NOBODY, reason: 'я'.repeat(500) }, 'not_found');

  // Another organisation: the same answer as for a uuid that does not exist, and nothing about the line leaks.
  const foreign = [
    [REFRESH, 'line_uuid', process.env.SO3819_FOREIGN_LINE_UUID],
    [KEEP, 'line_uuid', process.env.SO3819_FOREIGN_LINE_UUID],
    [BULK, 'batch_uuid', process.env.SO3819_FOREIGN_BATCH_UUID],
  ];
  for (const [route, field, uuid] of foreign) {
    if (!uuid) {
      facts.push({ label: `TC4 ${route}`, skipped: 'no uuid of another organisation in the env' });
      continue;
    }
    await refused(`TC4 ${route} another organisation`, route, { [field]: uuid }, 'not_found');
  }

  if (process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true') return;

  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const name = `qa-SO-3819-${stamp}`;
  const account = `62${stamp.slice(-9)}`;
  const newAccount = `63${stamp.slice(-9)}`;
  const beneficiaryUuid = findDeep((await ok(await api.createBeneficiary({
    display_name: name, creator_comment: 'SO-3819',
  }), 'create beneficiary')).result, 'beneficiary_uuid');
  const destinationUuid = findDeep((await ok(await api.createBeneficiaryDestination({
    beneficiary_uuid: beneficiaryUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: account,
  }), 'create destination')).result, 'destination_uuid');
  const batchUuid = findDeep((await ok(await api.createBatch({
    name, client_batch_reference: name,
  }), 'create batch')).result, 'batch_uuid');
  facts.push({ label: 'data', name, beneficiaryUuid, destinationUuid, batchUuid });
  const readLine = async () => {
    const batch = (await api.getBatchByUuid(batchUuid, { include_items: true })).result.batch;
    return (batch.draft_line_items || batch.line_items || [])[0];
  };

  try {
    await ok(await api.addBatchDraftLine({
      batch_uuid: batchUuid, beneficiary_uuid: beneficiaryUuid, destination_uuid: destinationUuid,
      amount: '10.00', reference: 'SO3819', internal_reference: name,
    }), 'add line');
    // A draft line is not a batch line yet: its uuid changes on submit.
    const draftLineUuid = (await readLine()).line_uuid;
    await refused('TC5 refresh of a draft line', REFRESH, { line_uuid: draftLineUuid }, 'not_found');
    await refused('TC5 keep of a draft line', KEEP, { line_uuid: draftLineUuid }, 'not_found');
    await refused('TC5 bulk on a draft batch', BULK, { batch_uuid: batchUuid }, 'not_allowed');

    await ok(await api.submitBatch({ batch_uuid: batchUuid, force_submit: true }), 'submit batch');
    const lineUuid = (await readLine()).line_uuid;
    await refused('TC5 refresh on a submitted batch', REFRESH, { line_uuid: lineUuid }, 'not_allowed');
    await ok(await api.returnBatchForEdit({ batch_uuid: batchUuid, reason: 'SO-3819' }), 'return for edit');

    await refused('TC6 keep with nothing changed', KEEP, { line_uuid: lineUuid }, 'not_allowed');
    const unchanged = await call('TC6 refresh with nothing changed', REFRESH, { line_uuid: lineUuid });
    expect.soft(unchanged.status).toBe(200);
    expect.soft(unchanged.body.result?.refreshed_line_uuids).toEqual([]);
    expect.soft(unchanged.body.result?.unchanged_line_uuids).toEqual([lineUuid]);

    await ok(await api.updateBeneficiaryDestination({
      destination_uuid: destinationUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: newAccount,
    }), 'change the account in the catalogue');
    const before = await readLine();
    expect.soft(before?.catalog_diff?.catalog_changed, 'the line reports the change').toBe(true);

    const kept = await call('TC7 keep', KEEP, { line_uuid: lineUuid, reason: 'SO-3819 keep' });
    expect.soft(kept.status).toBe(200);
    expect.soft(kept.body.result?.kept_line_uuids).toEqual([lineUuid]);
    expect.soft((await readLine())?.payment_snapshot?.credentials, 'keep does not change the line')
      .toEqual(before?.payment_snapshot?.credentials);

    const refreshed = await call('TC8 refresh', REFRESH, { line_uuid: lineUuid });
    expect.soft(refreshed.status).toBe(200);
    expect.soft(refreshed.body.result?.refreshed_line_uuids).toEqual([lineUuid]);
    expect.soft(refreshed.body.result?.unchanged_line_uuids).toEqual([]);
    expect.soft(refreshed.body.result?.batch?.status).toBe('returned_for_edit');
    expect.soft((await readLine())?.payment_snapshot?.credentials, 'refresh takes the new account')
      .not.toEqual(before?.payment_snapshot?.credentials);

    const bulk = await call('TC9 bulk refresh, all up to date', BULK, { batch_uuid: batchUuid });
    expect.soft(bulk.status).toBe(200);
    expect.soft(bulk.body.result?.refreshed_line_uuids).toEqual([]);
    expect.soft(bulk.body.result?.unchanged_line_uuids).toEqual([lineUuid]);
    expect.soft(bulk.body.result?.skipped).toEqual([]);
  } finally {
    const deleted = await api.markBatchDeleted({ batch_uuid: batchUuid, reason: 'SO-3819 cleanup' });
    const removed = await api.deleteBeneficiaryDestination({ destination_uuid: destinationUuid, reason: 'SO-3819 cleanup' });
    facts.push({ label: 'cleanup', batch_deleted: deleted.status(), destination_deleted: removed.status() });
  }
});
