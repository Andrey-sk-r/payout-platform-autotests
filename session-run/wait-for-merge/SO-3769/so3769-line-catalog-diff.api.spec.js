// WAIT FOR MERGE: SO-3769 — line-vs-catalog diff: payment_snapshot and catalog_diff of a batch line, in the batch
// detail and in the org-wide line list. Written by the contract of the epic branch SO-2705. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3769 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3769: catalog_diff is only in the epic branch SO-2705 (README.md)');

const PP = '/v1/payout-platform/';
const SOURCES = ['snapshot', 'no_snapshot', 'snapshot_unreadable'];
const STATUSES = ['unchanged', 'pending', 'approved', 'rejected', 'deleted', 'missing'];
const mutating = () => optionalEnv('ALLOW_MUTATING_BATCH_TESTS') === 'true';

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function json(response, label) {
  // Report status and public body only; toBeOK can print the Authorization header.
  expect(response.ok(), `${label}: ${response.status()} ${response.ok() ? '' : (await response.text()).slice(0, 300)}`).toBe(true);
  return response.json();
}

// The rules that hold for a line in any state.
function expectConsistent(line) {
  const label = `line ${line.line_uuid} (${line.status})`;
  const diff = line.catalog_diff;
  expect(diff, `${label}: catalog_diff`).toBeTruthy();
  expect(SOURCES, `${label}: source`).toContain(diff.source);
  expect(STATUSES, `${label}: catalog_data_status`).toContain(diff.catalog_data_status);
  // nullable fields are present in the answer, null is not the same as a missing key
  expect(Object.keys(diff), label).toEqual(expect.arrayContaining(['catalog_changed', 'approve_blocked', 'uses_stale_snapshot']));
  if (diff.source === 'snapshot') {
    expect(typeof diff.catalog_changed, `${label}: catalog_changed`).toBe('boolean');
    expect(diff.uses_stale_snapshot, `${label}: uses_stale_snapshot`).toBe(diff.catalog_changed);
  } else {
    expect(diff.catalog_changed, `${label}: catalog_changed without a snapshot`).toBeNull();
    expect(diff.uses_stale_snapshot, `${label}: uses_stale_snapshot without a snapshot`).toBe(false);
  }
  if (line.status === 'queued') expect(typeof diff.approve_blocked, `${label}: approve_blocked`).toBe('boolean');
  else expect(diff.approve_blocked, `${label}: approve_blocked of a line nobody approves`).toBeNull();
  if (diff.catalog_data_status === 'unchanged') {
    expect(diff.catalog_changed, `${label}: unchanged is a full all-clear`).toBe(false);
    expect(diff.approve_blocked, `${label}: unchanged is a full all-clear`).toBe(false);
  }
}

test.describe('SO-3769 line-vs-catalog diff', () => {
  test.describe.configure({ mode: 'serial' });

  let api;
  const cleanup = { batches: [], destinations: [], beneficiaries: [] };
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);

  const detail = async (batchUuid) => (await api.getBatchByUuid(batchUuid)).result.batch;
  const orgLines = async (params = {}) =>
    (await json(await api.get(`${PP}batch/line/get-list`, { params: { limit: 100, offset: 0, ...params } }), 'org line list')).result.list;

  let phoneCounter = 0;
  const phone = () => `2782${String(Date.now() + (phoneCounter += 1)).slice(-7)}`;

  // The epic approves a beneficiary package at the version the checker saw: updated_at of the beneficiary and of
  // every pending destination.
  async function approvePackage(beneficiaryUuid) {
    const beneficiary = (await api.getBeneficiaryDetails(beneficiaryUuid)).result.beneficiary.beneficiary;
    const pending = (beneficiary.destinations || []).filter((d) => d.status === 'pending');
    if (!pending.length && !beneficiary.is_name_pending_approval) return;
    await json(await api.post(`${PP}beneficiary/approve`, { data: {
      beneficiary_uuid: beneficiaryUuid, updated_at: beneficiary.updated_at,
      // Synthetic beneficiaries in this suite contain no documents. Explicitly confirm that empty set.
      document_uuid_list: [],
      destinations: pending.map((d) => ({ destination_uuid: d.destination_uuid, updated_at: d.updated_at })),
    } }), 'approve beneficiary package');
  }

  async function submittedBatch(name) {
    const beneficiaryUuid = (await json(await api.createBeneficiary({ display_name: `qa-SO-3769-${name}-${stamp}` }), 'create beneficiary'))
      .result.beneficiary.beneficiary_uuid;
    cleanup.beneficiaries.push(beneficiaryUuid);
    const phoneNumber = phone();
    const destinationUuid = (await json(await api.createBeneficiaryDestination({
      beneficiary_uuid: beneficiaryUuid, rail: 'e-wallet', phone_number: phoneNumber,
    }), 'create destination')).result.destination.destination_uuid;
    cleanup.destinations.push(destinationUuid);
    await approvePackage(beneficiaryUuid);
    const batch = (await json(await api.createBatch({
      name: `qa-SO-3769-${name}-${stamp}`, client_batch_reference: `qa-SO-3769-${name}-${stamp}`,
    }), 'create batch')).result.batch;
    cleanup.batches.push(batch.batch_uuid);
    await json(await api.addBatchDraftLine({
      batch_uuid: batch.batch_uuid, destination_uuid: destinationUuid, amount: '50.00', reference: `qa-SO-3769 ${stamp}`,
    }), 'add draft line');
    const draft = await detail(batch.batch_uuid);
    await json(await api.submitBatch({ batch_uuid: batch.batch_uuid }), 'submit batch');
    return { batchUuid: batch.batch_uuid, beneficiaryUuid, destinationUuid, phoneNumber, draftLine: draft.draft_line_items[0] };
  }

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  });

  test.afterAll(async () => {
    for (const uuid of cleanup.batches) await api.cancelBatch({ batch_uuid: uuid, reason: 'qa-SO-3769 cleanup' });
    for (const uuid of cleanup.destinations) await api.deleteBeneficiaryDestination({ destination_uuid: uuid, reason: 'qa-SO-3769 cleanup' });
    for (const uuid of cleanup.beneficiaries) await api.post(`${PP}beneficiary/archive`, { data: { beneficiary_uuid: uuid } });
  });

  test('TC1: every beneficiary line of the org-wide list carries a consistent catalog_diff, card lines carry none', async () => {
    const lines = await orgLines();
    expect(lines.length, 'the organisation has batch lines').toBeGreaterThan(0);
    for (const line of lines) {
      if (line.customer_uuid) expect(line.catalog_diff, `card line ${line.line_uuid}`).toBeFalsy();
      else expectConsistent(line);
    }
  });

  test('TC2: batch details of every status carry the same diff as the list', async () => {
    const batches = (await api.listBatches({ limit: 100, offset: 0 })).result.list;
    const byStatus = new Map(batches.filter((b) => b.status !== 'draft').map((b) => [b.status, b]));
    for (const [status, item] of byStatus) {
      const batch = await detail(item.batch_uuid);
      for (const line of (batch.line_items || []).filter((l) => !l.customer_uuid)) {
        await test.step(`${status} ${line.line_uuid}`, () => expectConsistent(line));
      }
    }
  });

  test('TC3: draft has a passive indicator, a fresh submitted line is unchanged and not blocked', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('same');
    expect(data.draftLine.catalog_diff).toMatchObject({ source: 'draft', catalog_data_status: 'approved', catalog_changed: null, approve_blocked: null, uses_stale_snapshot: false });
    const line = (await detail(data.batchUuid)).line_items[0];
    expect(line.payment_snapshot.beneficiary_name).toBe(`qa-SO-3769-same-${stamp}`);
    expect(line.catalog_diff).toMatchObject({ source: 'snapshot', catalog_changed: false, catalog_data_status: 'unchanged', uses_stale_snapshot: false, approve_blocked: false });
    const listed = (await orgLines()).find((l) => l.line_uuid === line.line_uuid);
    expect(listed.catalog_diff).toMatchObject({ source: 'snapshot', catalog_changed: false, catalog_data_status: 'unchanged', approve_blocked: false });
  });

  test('TC4: a renamed beneficiary is a change, the snapshot keeps the old name', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('rename');
    const newName = `qa-SO-3769-renamed-${stamp}`;
    await json(await api.updateBeneficiary({ beneficiary_uuid: data.beneficiaryUuid, display_name: newName }), 'rename beneficiary');
    const line = (await detail(data.batchUuid)).line_items[0];
    expect(line.payment_snapshot.beneficiary_name).toBe(`qa-SO-3769-rename-${stamp}`);
    expect(line.catalog_diff).toMatchObject({
      catalog_changed: true, uses_stale_snapshot: true,
      snapshot_beneficiary_name: `qa-SO-3769-rename-${stamp}`, catalog_beneficiary_name: newName,
    });
    expect(line.catalog_diff.catalog_data_status).not.toBe('unchanged');
  });

  test('TC5: a deleted destination with the same details is shown as deleted, never as unchanged', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('deleted');
    const deleted = (await json(await api.deleteBeneficiaryDestination({
      destination_uuid: data.destinationUuid, reason: 'qa-SO-3769 TC5',
    }), 'delete destination')).result;
    const affected = deleted.affected_batches.find((b) => b.batch_uuid === data.batchUuid);
    expect(affected, 'the submitted batch is affected').toBeTruthy();
    // Editable destinations on: the line moves onto a frozen copy and stays payable. Off: it is left on the deleted entry.
    const moved = (affected.lines || []).length === 1;
    const line = (await detail(data.batchUuid)).line_items[0];
    expectConsistent(line);
    expect(line.catalog_diff).toMatchObject({ source: 'snapshot', catalog_changed: false, catalog_data_status: 'deleted', approve_blocked: !moved });
  });

  test('TC6: edited details show was/is, pending blocks the approve, the approved edit stays a change', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('edited');
    const newPhone = phone();
    const edited = await api.updateBeneficiaryDestination({ destination_uuid: data.destinationUuid, rail: 'e-wallet', phone_number: newPhone });
    test.skip(!edited.ok(), 'The organisation has no editable destinations: an approved destination cannot be edited');
    const read = async () => (await detail(data.batchUuid)).line_items[0].catalog_diff;

    let diff = await read();
    expect(diff).toMatchObject({ catalog_changed: true, uses_stale_snapshot: true, catalog_data_status: 'pending', approve_blocked: true });
    expect(JSON.stringify(diff.snapshot_credentials), 'was').toContain(data.phoneNumber.slice(-7));
    expect(JSON.stringify(diff.catalog_credentials), 'is').toContain(newPhone.slice(-7));

    await approvePackage(data.beneficiaryUuid);
    diff = await read();
    // approve_blocked is left out on purpose: see the open question in README.md
    expect(diff).toMatchObject({ catalog_changed: true, uses_stale_snapshot: true, catalog_data_status: 'approved' });
  });
});
