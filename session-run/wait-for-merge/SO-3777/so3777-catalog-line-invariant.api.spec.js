// WAIT FOR MERGE: SO-3777 — the catalogue and a batch line live apart: no catalogue action rewrites a line.
// Approve runs only under flags: ALLOW_SCHEDULED_APPROVE (a date 30 days ahead, called back) and ALLOW_IMMEDIATE_APPROVE
// (24 x R1 are paid through a mock provider), ALLOW_INSUFFICIENT_BALANCE_BATCH (a batch above the balance, cancelled unpaid). The code is in the epic SO-2705. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const enabled = process.env.RUN_SO3777 === 'true' && process.env.ALLOW_MUTATING_BATCH_TESTS === 'true';
test.skip(!enabled, 'WAIT_FOR_MERGE_TO_REGRESS_SO-3777: the epic SO-2705 is not in master yet (README.md)');

const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const REASON = 'SO-3777 autotest';
const STAMP = Date.now().toString().slice(-7);
const ACTIONS = ['edit', 'delete', 'reject', 'approve'];
const KINDS = ['approved', 'pending', 'one_time'];
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

let api;
let batches;
let people;
let accountNo = 100;

const post = async (path, data) => {
  const response = await api.post(path, { data });
  return { status: response.status(), body: await response.json() };
};
const ok = async (path, data) => {
  const { status, body } = await post(path, data);
  expect(status, `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
  return body.result;
};
const refusal = (code) => ({ status: 400, body: { error: { code } } });
const bank = () => ({
  rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: `6${STAMP}${String(accountNo++).padStart(3, '0')}`,
});
const batchOf = async (uuid) => (await api.getBatchByUuid(uuid, { include_items: true })).result.batch;
const linesOf = (batch) => (batch.line_items?.length ? batch.line_items : batch.draft_line_items) || [];
const byRef = async (uuid) => Object.fromEntries(linesOf(await batchOf(uuid)).map((l) => [l.reference, l]));
const person = async (uuid) => (await api.getBeneficiaryDetails(uuid)).result.beneficiary.beneficiary;
const snapshotAccount = (line) => line.payment_snapshot?.credentials?.bank_account_number;
const totals = ({ status, total_amount, total_fee_amount, total_count }) => ({ status, total_amount, total_fee_amount, total_count });
// What belongs to the line and must survive any catalogue action
const own = (l) => [l.payment_snapshot || null, l.amount, l.fee_amount, l.status, l.reference];

const newPerson = async (label) => {
  const { beneficiary } = await ok(`${B}/create`, { display_name: `qa-SO-3777-${label}-${STAMP}`, creator_comment: REASON });
  people.push(beneficiary.beneficiary_uuid);
  return beneficiary.beneficiary_uuid;
};
const decide = (d, status) => post(`${B}/destination-change-status`, {
  destination_uuid: d.destination_uuid, status, reason: REASON, updated_at: d.updated_at,
});
const newDetails = async (owner, approved = true, credentials = bank()) => {
  const { destination } = await ok(`${B}/create-destination`, { beneficiary_uuid: owner, ...credentials });
  if (approved) expect((await decide(destination, 'approved')).status).toBe(200);
  return { ...credentials, uuid: destination.destination_uuid };
};
const edit = (uuid, credentials = bank()) => post(`${B}/update-destination`, { destination_uuid: uuid, ...credentials });
const remove = (uuid) => post(`${B}/destination/delete-destination`, { destination_uuid: uuid, reason: REASON });
const submit = (uuid) => ok(`${P}/batch/status/submit`, { batch_uuid: uuid, force_submit: false });
const giveBack = (uuid) => ok(`${P}/batch/status/return-for-edit`, { batch_uuid: uuid, reason: REASON });
const newBatch = async (label, lines, status = 'submitted', extra = {}) => {
  // The returned_for_edit label is not a valid client reference; use hyphens.
  const name = `qa-SO-3777-${label.replace(/_/g, '-')}-${STAMP}`;
  const { batch: { batch_uuid: uuid } } = await ok(`${P}/batch/create`, { name, client_batch_reference: name, ...extra });
  batches.push(uuid);
  for (const line of lines) await ok(`${P}/batch/draft-line/add`, { batch_uuid: uuid, ...line });
  if (status !== 'draft') await submit(uuid);
  if (status === 'returned_for_edit') await giveBack(uuid);
  if (status === 'cancelled') await ok(`${P}/batch/status/cancel`, { batch_uuid: uuid, reason: REASON });
  return uuid;
};
const approvePerson = async (uuid) => {
  const { updated_at, destinations } = await person(uuid);
  return ok(`${B}/approve`, {
    beneficiary_uuid: uuid, updated_at,
    document_uuid_list: [], // This fixture has no documents.
    destinations: destinations.filter((d) => d.status === 'pending').map((d) => ({ destination_uuid: d.destination_uuid, updated_at: d.updated_at })),
  });
};

test.beforeAll(async ({ playwright }) => {
  api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;
});
test.beforeEach(() => { batches = []; people = []; });
// Lines are removed first: a line of a deleted batch still blocks the archive of its beneficiary (SO-5523)
test.afterEach(async () => {
  for (const uuid of batches) {
    let { status } = await batchOf(uuid);
    if (status === 'approved') {
      expect.soft((await post(`${P}/batch/status/scheduled-cancel`, { batch_uuid: uuid, reason: REASON })).status, 'call back').toBe(200);
      status = 'submitted';
    }
    if (status === 'insufficient_balance') {
      expect.soft((await post(`${P}/batch/status/cancel`, { batch_uuid: uuid, reason: REASON })).status, 'cancel unpaid').toBe(200);
      continue;
    }
    if (/^(cancelled|processing|completed)/.test(status)) continue; // cannot be deleted
    if (status === 'submitted') await post(`${P}/batch/status/return-for-edit`, { batch_uuid: uuid, reason: REASON });
    for (const l of linesOf(await batchOf(uuid))) {
      if (status === 'draft') await post(`${P}/batch/draft-line/delete`, { line_uuid: l.line_uuid });
      else await post(`${P}/batch/line/delete`, { line_uuid: l.line_uuid, reason: REASON });
    }
    expect.soft((await post(`${P}/batch/status/mark-deleted`, { batch_uuid: uuid, reason: REASON })).status, 'cleanup').toBe(200);
  }
  for (const uuid of people) {
    for (const d of (await person(uuid)).destinations || []) if (d.status !== 'deleted') await remove(d.destination_uuid);
    await post(`${B}/archive`, { beneficiary_uuid: uuid });
  }
});

for (const status of ['draft', 'submitted', 'returned_for_edit', 'cancelled']) {
  test(`SO-3777 matrix: a line in ${status} survives every catalogue action`, async () => {
    const live = ['submitted', 'returned_for_edit'].includes(status);
    const owner = await newPerson(`m-${status}`);
    const cells = ACTIONS.flatMap((action) => KINDS.map((kind) => ({ action, kind, reference: `${action} ${kind.replace('_', ' ')}` })))
      .filter(({ kind }) => status !== 'draft' || kind !== 'one_time');
    const lines = [];
    for (const [i, { kind, reference }] of cells.entries()) {
      lines.push({
        reference, amount: `1.${10 + i}`,
        ...(kind === 'one_time'
          ? { beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3777-${reference}-${STAMP}` }, destination: bank() } }
          : { destination_uuid: (await newDetails(owner, kind === 'approved')).uuid }),
      });
    }
    const uuid = await newBatch(`m-${status}`, lines, status);
    const batchBefore = await batchOf(uuid);
    const before = await byRef(uuid);
    await sleep(1100); // the version has second precision

    for (const { action, kind, reference } of cells) {
      const { destination: d } = before[reference];
      const answer = await {
        edit: () => edit(d.destination_uuid),
        delete: () => remove(d.destination_uuid),
        reject: () => decide(d, 'rejected'),
        approve: () => decide(d, 'approved'),
      }[action]();
      const refused = live && kind === 'one_time' && ['edit', 'delete'].includes(action);
      expect(answer, reference).toMatchObject(refused ? refusal('not_allowed') : { status: 200 });
    }

    const after = await byRef(uuid);
    expect(totals(await batchOf(uuid))).toEqual(totals(batchBefore));
    for (const { action, kind, reference } of cells) {
      const line = after[reference];
      expect(own(line), reference).toEqual(own(before[reference]));
      if (status === 'draft') {
        expect(line.payment_snapshot || null, `${reference}: a draft has no snapshot`).toBeNull();
        expect(line.updated_at, `${reference}: nothing is written`).toBe(before[reference].updated_at);
        expect(line.destination.status, reference)
          .toBe({ edit: 'pending', delete: 'deleted', reject: 'rejected', approve: 'approved' }[action]);
      }
      if (!live) continue;
      if (action === 'edit' && kind !== 'one_time') {
        expect(line.catalog_diff, reference).toMatchObject({ catalog_changed: true, catalog_data_status: 'pending', approve_blocked: true });
        expect(line.destination.bank_account_number, reference).not.toBe(snapshotAccount(line));
      }
      if (action === 'delete' && kind === 'approved') {
        expect(line.destination.status, 'the line moves to a frozen copy').toBe('one_time');
        expect(line.catalog_diff, reference).toMatchObject({ catalog_data_status: 'deleted', approve_blocked: false });
      }
      if (action === 'delete' && kind === 'pending') {
        expect(line.destination.status, 'unapproved details get no copy').toBe('deleted');
        expect(line.catalog_diff.approve_blocked, reference).toBe(true);
      }
      if (action === 'reject') expect(line.catalog_diff.approve_blocked, reference).toBe(true);
      if (action === 'approve') expect(line.catalog_diff, reference).toMatchObject({ catalog_changed: false, approve_blocked: false });
    }
    if (status === 'draft') {
      const sent = await submit(uuid);
      expect(sent.submit_status, 'deleted and rejected details stop the submit').toBe('error');
      expect((await batchOf(uuid)).status).toBe('draft');
    }
  });
}

test('SO-3777 matrix: a line in approved survives every catalogue action, a draft and a submitted batch share the details', async () => {
  test.setTimeout(15 * 60_000);
  test.skip(process.env.ALLOW_SCHEDULED_APPROVE !== 'true' || !process.env.PLATFORM_APPROVAL_PHONE_OTP,
    'Set ALLOW_SCHEDULED_APPROVE=true and PLATFORM_APPROVAL_PHONE_OTP: the batch is approved with a date 30 days ahead.');
  const scheduled = `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;
  const owner = await newPerson('m-approved');
  const cells = ACTIONS.flatMap((action) => KINDS.map((kind) => ({ action, kind, reference: `${action} ${kind.replace('_', ' ')}` })));
  const lines = [];
  for (const [i, { kind, reference }] of cells.entries()) {
    lines.push({
      reference, amount: `1.${10 + i}`,
      ...(kind === 'one_time'
        ? { beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3777-${reference}-${STAMP}` }, destination: bank() } }
        : { destination_uuid: (await newDetails(owner)).uuid }),
    });
  }
  const uuid = await newBatch('m-approved', lines, 'submitted', { scheduled_at_sast: scheduled });
  const shared = { reference: 'SHARED', amount: '1.50', destination_uuid: lines[0].destination_uuid };
  const draft = await newBatch('shared-draft', [shared], 'draft');
  const submitted = await newBatch('shared-sub', [shared]);
  expect((await batchOf(uuid)).scheduled_at_sast, 'never approve without a future date').toBe(scheduled);
  expect((await api.requestBatchApprovalOtp({ batch_uuid: uuid })).ok(), 'request approval codes').toBe(true);
  await ok(`${P}/batch/approve`, {
    batch_uuid: uuid, force_approve: false, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP, email_otp: testOtp(),
  });
  const batchBefore = await batchOf(uuid);
  expect(batchBefore.status).toBe('approved');
  const before = await byRef(uuid);
  const others = { draft: await batchOf(draft), submitted: await batchOf(submitted) };

  await sleep(1100); // the version has second precision
  for (const { kind, reference } of cells) { // only approved details pass an approve: an edit makes them pending
    if (kind === 'pending') expect((await edit(before[reference].destination.destination_uuid)).status, reference).toBe(200);
  }
  await sleep(1100);
  const current = await byRef(uuid);
  for (const { action, kind, reference } of cells) {
    const { destination: d } = current[reference];
    const answer = await {
      edit: () => edit(d.destination_uuid),
      delete: () => remove(d.destination_uuid),
      reject: () => decide(d, 'rejected'),
      approve: () => decide(d, 'approved'),
    }[action]();
    const refused = action === 'delete' || (action === 'edit' && kind === 'one_time');
    expect(answer, reference).toMatchObject(refused ? refusal('not_allowed') : { status: 200 });
  }

  const batchAfter = await batchOf(uuid);
  expect(totals(batchAfter)).toEqual(totals(batchBefore));
  expect(batchAfter.scheduled_at_sast).toBe(scheduled);
  const after = await byRef(uuid);
  for (const { reference } of cells) expect(own(after[reference]), reference).toEqual(own(before[reference]));

  const sharedDraft = await batchOf(draft);
  expect([sharedDraft.updated_at, linesOf(sharedDraft)[0].updated_at], 'the draft is not written')
    .toEqual([others.draft.updated_at, linesOf(others.draft)[0].updated_at]);
  expect(linesOf(sharedDraft)[0].destination.status).toBe('pending');
  const [sent] = linesOf(await batchOf(submitted));
  expect(own(sent)).toEqual(own(linesOf(others.submitted)[0]));
  expect(sent.catalog_diff).toMatchObject({ catalog_changed: true, approve_blocked: true });
});

test('SO-3777 matrix: a line in processing and in completed survives every catalogue action', async () => {
  test.skip(process.env.ALLOW_IMMEDIATE_APPROVE !== 'true' || !process.env.PLATFORM_APPROVAL_PHONE_OTP,
    'Set ALLOW_IMMEDIATE_APPROVE=true and PLATFORM_APPROVAL_PHONE_OTP only where the payment provider is a mock: 24 x R1 are paid.');
  test.setTimeout(25 * 60_000);
  const owner = await newPerson('m-paid');
  const cells = ['processing', 'completed'].flatMap((stage) => ACTIONS.flatMap((action) => KINDS
    .map((kind) => ({ stage, action, kind, reference: `${stage} ${action} ${kind.replace('_', ' ')}` }))));
  const lines = [];
  for (const { kind, reference } of cells) {
    lines.push({
      reference, amount: '1',
      ...(kind === 'one_time'
        ? { beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3777-${reference}-${STAMP}` }, destination: bank() } }
        : { destination_uuid: (await newDetails(owner)).uuid }),
    });
  }
  const uuid = await newBatch('m-paid', lines);
  expect((await api.requestBatchApprovalOtp({ batch_uuid: uuid })).ok(), 'request approval codes').toBe(true);
  await ok(`${P}/batch/approve`, {
    batch_uuid: uuid, force_approve: false, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP, email_otp: testOtp(),
  });

  const run = async (stage) => {
    const mine = cells.filter((cell) => cell.stage === stage);
    const batchBefore = await batchOf(uuid);
    const before = await byRef(uuid);
    for (const { kind, reference } of mine) { // only approved details pass an approve: an edit makes them pending
      if (kind === 'pending') expect((await edit(before[reference].destination.destination_uuid)).status, reference).toBe(200);
    }
    await sleep(1100); // the version has second precision
    const current = await byRef(uuid);
    for (const { action, kind, reference } of mine) {
      const { destination: d } = current[reference];
      expect(d.status, reference).toBe(kind);
      const answer = await {
        edit: () => edit(d.destination_uuid),
        delete: () => remove(d.destination_uuid),
        reject: () => decide(d, 'rejected'),
        approve: () => decide(d, 'approved'),
      }[action]();
      const refused = stage === 'processing' && (action === 'delete' || (action === 'edit' && kind === 'one_time'));
      expect(answer, reference).toMatchObject(refused ? refusal('not_allowed') : { status: 200 });
    }
    expect(totals(await batchOf(uuid)), stage).toEqual(totals(batchBefore));
    const after = await byRef(uuid);
    for (const { reference } of cells) {
      expect([...own(after[reference]), after[reference].operation_uuid], reference)
        .toEqual([...own(before[reference]), before[reference].operation_uuid]);
    }
    return after;
  };

  // The mock keeps the batch in processing for 2-5 minutes
  await expect.poll(async () => (await batchOf(uuid)).status, { timeout: 180_000, intervals: [1000] }).toBe('processing');
  await expect.poll(async () => linesOf(await batchOf(uuid)).every((l) => l.status === 'processing' && l.operation_uuid), { timeout: 30_000 }).toBe(true);
  const sent = await run('processing');
  await expect.poll(async () => (await batchOf(uuid)).status, { timeout: 600_000, intervals: [5000] }).toBe('completed_success');
  const paid = await byRef(uuid);
  for (const { reference } of cells) {
    expect(paid[reference].status, reference).toBe('success');
    expect(paid[reference].payment_snapshot, `${reference}: paid by the snapshot`).toEqual(sent[reference].payment_snapshot);
  }
  await run('completed');
});

test('SO-3777 matrix: a line in insufficient_balance survives every catalogue action', async () => {
  test.skip(process.env.ALLOW_INSUFFICIENT_BALANCE_BATCH !== 'true' || !process.env.PLATFORM_APPROVAL_PHONE_OTP,
    'Set ALLOW_INSUFFICIENT_BALANCE_BATCH=true and PLATFORM_APPROVAL_PHONE_OTP only where the payment provider is a mock: a batch above the balance is approved.');
  test.setTimeout(25 * 60_000);
  const LIMIT = 5_000_000; // the EFT limit of a line
  const MARGIN = 5_000_000;
  const balance = async () => Number((await api.getDashboard()).result.dashboard.tenant_account.available_balance);
  const available = await balance();
  expect(available, 'the balance is read').toBeGreaterThanOrEqual(0);
  const big = Math.ceil((available + 2 * MARGIN) / LIMIT);
  test.skip(big > 60, 'The balance is too high for a batch above it');

  const owner = await newPerson('m-ib');
  const cells = ACTIONS.flatMap((action) => KINDS.map((kind) => ({ action, kind, reference: `${action} ${kind.replace('_', ' ')}` })));
  const { uuid: bigDetails } = await newDetails(owner);
  const lines = Array.from({ length: big }, (_, i) => ({ reference: `BIG${i + 1}`, amount: String(LIMIT), destination_uuid: bigDetails }));
  for (const { kind, reference } of cells) {
    lines.push({
      reference, amount: '1',
      ...(kind === 'one_time'
        ? { beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3777-${reference}-${STAMP}` }, destination: bank() } }
        : { destination_uuid: (await newDetails(owner)).uuid }),
    });
  }
  // Only a scheduled batch gets past the approve without the balance check, the scheduler compares it when the time comes
  const due = Date.now() + 14 * 60_000;
  const uuid = await newBatch('m-ib', lines, 'submitted', {
    scheduled_at_sast: new Date(due + 2 * 3600_000).toISOString().slice(0, 19).replace('T', ' '),
  });
  expect((await api.requestBatchApprovalOtp({ batch_uuid: uuid })).ok(), 'request approval codes').toBe(true);
  await ok(`${P}/batch/approve`, {
    batch_uuid: uuid, force_approve: false, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP, email_otp: testOtp(),
  });
  // A failure here leaves the batch approved and afterEach calls it back before it is due
  while (Date.now() < due - 45_000) {
    expect(await balance(), 'the balance must stay below the batch').toBeLessThan(big * LIMIT - MARGIN);
    await sleep(Math.max(0, Math.min(20_000, due - 45_000 - Date.now())));
  }
  await expect.poll(async () => (await batchOf(uuid)).status, { timeout: 240_000, intervals: [2000] }).toBe('insufficient_balance');

  const batchBefore = await batchOf(uuid);
  const before = await byRef(uuid);
  for (const { kind, reference } of cells) { // only approved details pass an approve: an edit makes them pending
    if (kind === 'pending') expect((await edit(before[reference].destination.destination_uuid)).status, reference).toBe(200);
  }
  await sleep(1100); // the version has second precision
  const current = await byRef(uuid);
  for (const { action, kind, reference } of cells) {
    const { destination: d } = current[reference];
    expect(d.status, reference).toBe(kind);
    const answer = await {
      edit: () => edit(d.destination_uuid),
      delete: () => remove(d.destination_uuid),
      reject: () => decide(d, 'rejected'),
      approve: () => decide(d, 'approved'),
    }[action]();
    const refused = action === 'delete' || (action === 'edit' && kind === 'one_time');
    expect(answer, reference).toMatchObject(refused ? refusal('not_allowed') : { status: 200 });
  }
  expect(totals(await batchOf(uuid))).toEqual(totals(batchBefore));
  const after = await byRef(uuid);
  for (const { reference } of lines) {
    expect(own(after[reference]), reference).toEqual(own(before[reference]));
    expect(after[reference].operation_uuid || null, `${reference}: nothing is paid`).toBeNull();
  }
});

test('SO-3777: one edit under 25 drafts, a submitted and a returned batch; an amount edit takes one new snapshot', async () => {
  const owner = await newPerson('fanout');
  const details = await newDetails(owner);
  const two = ['L1', 'L2'].map((reference, i) => ({ reference, amount: `2.0${i + 1}`, destination_uuid: details.uuid }));
  const drafts = [];
  for (let i = 0; i < 25; i += 1) drafts.push(await newBatch(`d${i}`, [two[0]], 'draft'));
  const submitted = await newBatch('fan-sub', two);
  const returned = await newBatch('fan-ret', two, 'returned_for_edit');
  const draftsBefore = await Promise.all(drafts.map(batchOf));
  const before = { submitted: await byRef(submitted), returned: await byRef(returned) };
  await sleep(1100);
  const next = bank();
  expect((await edit(details.uuid, next)).status).toBe(200);

  for (const [i, uuid] of drafts.entries()) {
    const draft = await batchOf(uuid);
    const [line] = linesOf(draft);
    expect([draft.updated_at, line.updated_at], 'the draft is not written').toEqual([draftsBefore[i].updated_at, linesOf(draftsBefore[i])[0].updated_at]);
    expect(line.destination).toMatchObject({ bank_account_number: next.bank_account_number, status: 'pending' });
  }
  for (const [label, uuid] of [['submitted', submitted], ['returned', returned]]) {
    const after = await byRef(uuid);
    for (const ref of ['L1', 'L2']) {
      expect(own(after[ref]), `${label} ${ref}`).toEqual(own(before[label][ref]));
      expect(after[ref].catalog_diff, `${label} ${ref}`).toMatchObject({ catalog_changed: true, approve_blocked: true });
    }
  }

  await ok(`${P}/batch/line/update`, { line_uuid: before.returned.L1.line_uuid, destination_uuid: details.uuid, amount: '2.51', reference: 'L1' });
  const after = await byRef(returned);
  expect([after.L1.amount, snapshotAccount(after.L1)]).toEqual(['2.51', next.bank_account_number]);
  expect(own(after.L2)).toEqual(own(before.returned.L2));
});

test('SO-3777: a pay run loaded again after the details were edited in place waits for a decision', async () => {
  test.skip(process.env.ALLOW_PAYROLL_IMPORT !== 'true', 'Set ALLOW_PAYROLL_IMPORT=true: pay runs are loaded into draft batches with the SimplePay key of the organisation.');
  const read = async (path, params) => {
    const response = await api.get(`${P}/${path}`, { params });
    return response.ok() ? (await response.json()).result : null;
  };
  let key;
  let runs = [];
  const { list: keys } = await read('provider-credential/get-list', { provider_code: 'simplepay', limit: 100, offset: 0 });
  for (const candidate of keys.filter((item) => item.is_active)) {
    const answer = await read('payroll-import/pay-run-list', { provider_credential_uuid: candidate.uuid });
    key = candidate;
    runs = answer?.pay_run_list.pay_run_list || [];
    if (runs.length) break;
  }
  test.skip(!runs.length, 'No SimplePay key the provider accepts, or it has no pay runs');

  const request = (uuid, run, resolution) => ({
    batch_uuid: uuid, provider_credential_uuid: key.uuid, payroll_list: [{ payment_run_id: String(run) }],
    ...(resolution ? { catalog_conflict_resolution: resolution } : {}),
  });
  const load = async (label, run, resolution) => {
    const uuid = await newBatch(`pay-${label}`, [], 'draft');
    await ok(`${P}/payroll-import/load-into-draft-batch`, request(uuid, run, resolution));
    await expect.poll(async () => {
      const { payroll_imports: imports } = await batchOf(uuid);
      return imports.length === 1 && !['queued', 'processing'].includes(imports[0].status);
    }, { timeout: 60_000, intervals: [1000] }).toBe(true);
    return uuid;
  };

  // Only a recipient this import has just created is edited: the others belong to someone else
  const startedAt = Date.now();
  let first;
  let mine;
  let run;
  for (const { payment_run_id: id } of runs.slice(0, 10)) {
    first = await load(`first-${id}`, id);
    for (const line of linesOf(await batchOf(first)).filter((l) => l.destination?.destination_uuid)) {
      const owner = await person(line.destination.beneficiary.beneficiary_uuid);
      const created = Date.parse(`${owner.created_at.replace(' ', 'T')}Z`);
      if (created >= startedAt - 2000 && line.destination.bank_account_number) { mine = line; break; }
    }
    if (mine) { run = id; break; }
  }
  test.skip(!mine, 'Every recipient of the first ten pay runs already exists');
  const owner = mine.destination.beneficiary.beneficiary_uuid;
  people.push(owner);
  const d = mine.destination;
  const uuidOf = d.destination_uuid;
  const details = (account) => ({
    rail: d.rail, bank_identifier: d.bank_identifier, bank_account_number: account,
    ...(d.bank_branch_code ? { bank_branch_code: d.bank_branch_code } : {}),
  });
  const catalogue = async () => ((await person(owner)).destinations || [])
    .map((item) => `${item.destination_uuid} ${item.status} ${item.bank_account_number}`).sort();
  const lineIn = async (uuid) => linesOf(await batchOf(uuid)).find((l) => l.reference === mine.reference && l.amount === mine.amount);
  const approveNow = async () => {
    const current = (await person(owner)).destinations.find((item) => item.destination_uuid === uuidOf);
    expect((await decide(current, 'approved')).status).toBe(200);
  };
  await approveNow();
  const sent = await newBatch('pay-sub', [{ reference: 'SUB', amount: '1', destination_uuid: uuidOf }]);
  const sentBefore = own((await byRef(sent)).SUB);
  await sleep(1100);
  const next = bank().bank_account_number;
  expect((await edit(uuidOf, details(next))).status).toBe(200);

  expect(await post(`${P}/payroll-import/load-into-draft-batch`, request(first, run)), 'the same batch').toMatchObject(refusal('invalid_value'));
  const check = async (label, resolution, expected) => {
    const uuid = await load(label, run, resolution);
    expect(await lineIn(uuid), label).toMatchObject(expected);
    expect(own((await byRef(sent)).SUB), `${label}: the submitted line`).toEqual(sentBefore);
  };
  const conflict = { validation_status: 'invalid', validation_errors: [{ field: 'destination', code: 'catalog_conflict', catalog_conflict: 'catalog_differs' }] };
  await check('pending', undefined, conflict);
  expect(await catalogue(), 'nothing is created silently').toEqual([`${uuidOf} pending ${next}`]);
  await approveNow();
  await check('approved', undefined, conflict);
  await check('catalog', 'use_catalog', { validation_status: 'valid', destination: { destination_uuid: uuidOf, bank_account_number: next } });
  expect(await catalogue()).toEqual([`${uuidOf} approved ${next}`]);
  await check('file', 'use_file', { validation_status: 'valid', destination: { status: 'pending', bank_account_number: d.bank_account_number } });
  expect(await catalogue(), 'the details of the file are added for approval').toHaveLength(2);
  expect((await lineIn(first)).destination, 'the first draft follows the catalogue').toMatchObject({ destination_uuid: uuidOf, bank_account_number: next });
});

test('SO-3777: the last details deleted, freed accounts reused, one person does it all', async () => {
  await test.step('The last details of a beneficiary leave, the line stays payable', async () => {
    const owner = await newPerson('last');
    const details = await newDetails(owner);
    const uuid = await newBatch('last', [{ reference: 'LAST', amount: '1.31', destination_uuid: details.uuid }]);
    const before = await byRef(uuid);
    expect((await remove(details.uuid)).status).toBe(200);
    const { LAST } = await byRef(uuid);
    expect(own(LAST)).toEqual(own(before.LAST));
    expect(LAST.catalog_diff).toMatchObject({ catalog_data_status: 'deleted', approve_blocked: false });
    expect((await person(owner)).destinations || []).toEqual([]);
    expect((await post(`${B}/archive`, { beneficiary_uuid: owner })).status, 'a live line blocks the archive').toBe(400);
  });

  await test.step('Accounts freed by an edit and a delete belong to another beneficiary, old lines keep them', async () => {
    const [x, y] = [await newPerson('freeX'), await newPerson('freeY')];
    const [x1, x2] = [await newDetails(x), await newDetails(x)];
    const uuid = await newBatch('free', [x1, x2].map((d, i) => ({ reference: `X${i + 1}`, amount: `1.4${i}`, destination_uuid: d.uuid })));
    const credentials = ({ uuid: _, ...rest }) => rest;
    const take = (d) => post(`${B}/create-destination`, { beneficiary_uuid: y, ...credentials(d) });
    for (const d of [x1, x2]) expect(await take(d), 'busy before').toMatchObject(refusal('account_already_exists'));
    expect((await edit(x1.uuid)).status).toBe(200);
    expect((await remove(x2.uuid)).status).toBe(200);
    const taken = [await newDetails(y, true, credentials(x1)), await newDetails(y, true, credentials(x2))];
    const other = await newBatch('freeY', taken.map((d, i) => ({ reference: `Y${i + 1}`, amount: `1.4${i + 2}`, destination_uuid: d.uuid })));
    const [mine, theirs] = [await byRef(uuid), await byRef(other)];
    for (const [i, d] of [x1, x2].entries()) {
      expect(snapshotAccount(mine[`X${i + 1}`])).toBe(d.bank_account_number);
      expect(snapshotAccount(theirs[`Y${i + 1}`])).toBe(d.bank_account_number);
    }
  });

  await test.step('The author approves their own beneficiary and their own edit', async () => {
    const owner = await newPerson('self');
    const details = await newDetails(owner, false);
    await approvePerson(owner);
    const uuid = await newBatch('self', [{ reference: 'SELF', amount: '1.51', destination_uuid: details.uuid }]);
    const next = bank();
    await sleep(1100);
    expect((await edit(details.uuid, next)).status).toBe(200);
    await approvePerson(owner);
    expect((await person(owner)).destinations.map((d) => d.status)).toEqual(['approved']);
    expect(snapshotAccount((await byRef(uuid)).SELF), 'the sent line keeps the old account').toBe(details.bank_account_number);
    await ok(`${P}/batch/status/return-for-edit`, { batch_uuid: uuid, reason: REASON });
    expect((await submit(uuid)).submit_status).toBe('success');
  });
});
