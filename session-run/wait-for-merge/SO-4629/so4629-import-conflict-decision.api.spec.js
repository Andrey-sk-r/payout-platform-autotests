// WAIT FOR MERGE: SO-4629 — the decision on an import row that disagrees with the beneficiary's catalogue survives
// two one-time edits and names the catalogue only for the beneficiary's own approved details (points 3 and 5); a pay
// run loaded twice adds its lines once (point 10, the ordinary repeat). Needs the SO-2705 epic branch. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4629 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4629: import follow-ups live in the SO-2705 epic branch (README.md)');
test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true', 'Set ALLOW_MUTATING_BATCH_TESTS=true to create draft batches');

const PP = '/v1/payout-platform/';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const linesOf = (batch) => (batch.line_items?.length ? batch.line_items : batch.draft_line_items) || [];
let sequence = 0;
const unique = () => `${Date.now()}${(sequence += 1)}`;
const phone = () => `2782${unique().slice(-7)}`;

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-4629 catalogue conflict decision and repeated pay run load', () => {
  test.describe.configure({ timeout: 300_000 });

  let api;
  let batches;
  let beneficiaries;
  let details;

  const result = async (response, label) => {
    expect(response.ok(), `${label}: ${response.ok() ? '' : await response.text()}`).toBeTruthy();
    return (await response.json()).result;
  };
  const post = async (path, data, label = path) => result(await api.post(`${PP}${path}`, { data }), label);
  const batchOf = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch;

  const newBatch = async () => {
    const name = `qa-SO-4629-${unique()}`;
    const { batch } = await post('batch/create', { name, client_batch_reference: name });
    batches.push(batch.batch_uuid);
    return batch.batch_uuid;
  };
  const newBeneficiary = async () => {
    const name = `qa-SO-4629-${unique()}`;
    const { beneficiary } = await post('beneficiary/create', { display_name: name, creator_comment: 'SO-4629 autotest' });
    beneficiaries.push(beneficiary.beneficiary_uuid);
    return { name, uuid: beneficiary.beneficiary_uuid };
  };
  const addDetails = async (beneficiary, phoneNumber, approve = true) => {
    const { destination } = await post('beneficiary/create-destination',
      { beneficiary_uuid: beneficiary.uuid, rail: 'e-wallet', phone_number: phoneNumber });
    details.push(destination.destination_uuid);
    if (approve) {
      await post('beneficiary/destination-change-status',
        { destination_uuid: destination.destination_uuid, status: 'approved', updated_at: destination.updated_at });
    }
    return destination.destination_uuid;
  };
  const deleteDetails = (uuid) => post('beneficiary/destination/delete-destination',
    { destination_uuid: uuid, reason: 'SO-4629 autotest' });

  // create_beneficiary=1 makes the row permanent: without it the row is one-time and never meets the catalogue.
  // A CSV row naming other details than the catalogue is saved invalid with catalog_conflict.
  const conflictRow = async (beneficiary, filePhone, kind) => {
    const batchUuid = await newBatch();
    const csv = `beneficiary_name,rail,phone_number,amount,reference,create_beneficiary\n${beneficiary.name},e-wallet,${filePhone},60.00,qa-SO-4629,1\n`;
    await result(await api.uploadBatchFile({ batchUuid,
      file: { name: 'qa-so-4629.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } }), 'upload csv');
    let batch;
    for (let i = 0; i < 45 && !(batch && linesOf(batch).length); i += 1) {
      await sleep(2_000);
      batch = await batchOf(batchUuid);
    }
    expect(linesOf(batch), 'the file gives one row').toHaveLength(1);
    const [line] = linesOf(batch);
    const marker = (line.validation_errors || []).find((error) => error.code === 'catalog_conflict');
    expect(marker, 'the row waits on a catalogue conflict (editable_destination is on)').toMatchObject({ catalog_conflict: kind });
    return { batchUuid, lineUuid: line.line_uuid, marker };
  };
  const updateLine = async (row, target) => {
    await post('batch/draft-line/update', { line_uuid: row.lineUuid, amount: '60.00', reference: 'qa-SO-4629', ...target });
    return linesOf(await batchOf(row.batchUuid)).find((line) => line.line_uuid === row.lineUuid);
  };
  const oneTime = (beneficiary, phoneNumber) => ({ beneficiary: { is_one_time: true,
    beneficiary: { display_name: beneficiary.name }, destination: { rail: 'e-wallet', phone_number: phoneNumber } } });

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  });
  test.beforeEach(() => { batches = []; beneficiaries = []; details = []; });
  // A submitted batch cannot be marked deleted: it is returned to the maker first.
  test.afterEach(async () => {
    for (const batchUuid of batches) {
      const { status } = await batchOf(batchUuid);
      if (status === 'submitted') await api.returnBatchForEdit({ batch_uuid: batchUuid, reason: 'SO-4629 autotest cleanup' });
      await api.markBatchDeleted({ batch_uuid: batchUuid });
    }
    // A beneficiary with approved details cannot be archived: its details are deleted first.
    for (const uuid of details) await api.deleteBeneficiaryDestination({ destination_uuid: uuid, reason: 'SO-4629 autotest cleanup' });
    for (const uuid of beneficiaries) await post('beneficiary/archive', { beneficiary_uuid: uuid }, 'cleanup: archive');
  });

  test('TC5: deleted details, one-time with other details, one-time with the file details — the audit keeps the deletion', async () => {
    const beneficiary = await newBeneficiary();
    const filePhone = phone();
    const deletedUuid = await addDetails(beneficiary, filePhone);
    await deleteDetails(deletedUuid);
    const row = await conflictRow(beneficiary, filePhone, 'catalog_deleted');
    expect(row.marker.deleted_destination_uuid).toBe(deletedUuid);

    const other = await updateLine(row, oneTime(beneficiary, phone()));
    expect(other.catalog_conflict_decision ?? null, 'other details decide nothing').toBeNull();
    const back = await updateLine(row, oneTime(beneficiary, filePhone));
    expect(back.catalog_conflict_decision).toMatchObject(
      { conflict: 'catalog_deleted', resolution: 'use_file', deleted_destination_uuid: deletedUuid });
    expect(JSON.stringify(back), 'the comparison key is not shown').not.toContain('file_match_key');
    expect(back.catalog_conflict_decision.file_details, 'file details are masked').not.toContain(filePhone.slice(2));

    const submitted = await post('batch/status/submit', { batch_uuid: row.batchUuid, force_submit: false });
    expect(submitted.batch.status, JSON.stringify(submitted.validation_errors)).toBe('submitted');
    const { audit_log: log } = await result(await api.get(`${PP}batch/audit-log/get-history`,
      { params: { batch_uuid: row.batchUuid, limit: 100, offset: 0 } }), 'audit');
    const added = log.map((entry) => entry.summary).filter((summary) => summary.startsWith('New line item added'));
    expect(added.some((summary) => /deleted entry with these details.*decision: use_file/.test(summary)), added.join(' | ')).toBeTruthy();
    expect(JSON.stringify(log)).not.toContain('file_match_key');
  });

  test('TC5b: the decision is dropped when the one-time details change to another account', async () => {
    const beneficiary = await newBeneficiary();
    await addDetails(beneficiary, phone());
    const filePhone = phone();
    const row = await conflictRow(beneficiary, filePhone, 'catalog_differs');
    const decided = await updateLine(row, oneTime(beneficiary, filePhone));
    expect(decided.catalog_conflict_decision).toMatchObject({ conflict: 'catalog_differs', resolution: 'use_file' });
    const changed = await updateLine(row, oneTime(beneficiary, phone()));
    expect(changed.catalog_conflict_decision ?? null).toBeNull();
  });

  test('TC6: use_catalog is recorded only for the approved details of the same beneficiary', async () => {
    const beneficiary = await newBeneficiary();
    const ownApproved = await addDetails(beneficiary, phone());
    const otherApproved = await addDetails(await newBeneficiary(), phone());

    // The files are processed by a scheduler about once a minute, so the rows are imported together.
    const [ownRow, otherRow, pendingRow] = await Promise.all(
      [1, 2, 3].map(() => conflictRow(beneficiary, phone(), 'catalog_differs')));
    const own = await updateLine(ownRow, { destination_uuid: ownApproved });
    expect(own.catalog_conflict_decision).toMatchObject({ resolution: 'use_catalog', catalog_destination_uuid: ownApproved });

    const ownPending = await addDetails(beneficiary, phone(), false);
    for (const [label, chosen, row] of [
      ['details of another beneficiary', otherApproved, otherRow],
      ['own details awaiting approval', ownPending, pendingRow],
    ]) {
      const { catalog_conflict_decision: decision } = await updateLine(row, { destination_uuid: chosen });
      expect(decision, label).toMatchObject({ conflict: 'catalog_differs' });
      expect(decision.resolution || '', `${label}: no side is picked`).toBe('');
      expect(decision.catalog_destination_uuid || '', `${label}: no catalogue entry`).toBe('');
    }
  });

  test('TC3: a pay run loaded twice adds its lines once', async () => {
    const { list } = await result(await api.get(`${PP}provider-credential/get-list`, { params: { limit: 100, offset: 0 } }), 'keys');
    let key;
    let runs = [];
    for (const candidate of list.filter((item) => item.is_active && ['simplepay', 'payspace'].includes(item.provider_code))) {
      const response = await api.get(`${PP}payroll-import/pay-run-list`, { params: { provider_credential_uuid: candidate.uuid } });
      if (!response.ok()) continue;
      key = candidate;
      runs = (await response.json()).result.pay_run_list.pay_run_list;
      if (runs.length) break;
    }
    test.skip(!runs.length, 'No SimplePay or PaySpace key the provider accepts, or it has no pay runs');

    const load = async (batchUuid, runId) => {
      await post('payroll-import/load-into-draft-batch',
        { batch_uuid: batchUuid, provider_credential_uuid: key.uuid, payroll_list: [{ payment_run_id: runId }] });
      let batch;
      for (let i = 0; i < 20; i += 1) {
        await sleep(2_000);
        batch = await batchOf(batchUuid);
        if (batch.payroll_imports.every((item) => !['queued', 'processing'].includes(item.status))) break;
      }
      return batch;
    };
    for (const run of runs.slice(0, 3)) {
      const batchUuid = await newBatch();
      const first = await load(batchUuid, run.payment_run_id);
      if (!first.payroll_imports[0].created_line_count) continue;
      // A completed pay run is rejected explicitly instead of returning an empty successful action.
      // Verify the exact rejection and independently read the batch to prove no additional lines or import records.
      const repeat = await api.post(`${PP}payroll-import/load-into-draft-batch`, { data: {
        batch_uuid: batchUuid, provider_credential_uuid: key.uuid,
        payroll_list: [{ payment_run_id: run.payment_run_id }],
      } });
      expect(repeat.status(), 'duplicate pay run is refused').toBe(400);
      const duplicateError = (await repeat.json()).error;
      expect(duplicateError.code).toBe('invalid_value');
      expect(duplicateError.detail).toContain('All selected payroll imports are already queued, processing, or completed.');
      const second = await batchOf(batchUuid);
      expect(second.payroll_imports).toHaveLength(1);
      expect(second.payroll_imports[0]).toMatchObject({ status: first.payroll_imports[0].status, created_line_count: first.payroll_imports[0].created_line_count });
      expect(linesOf(second).map((line) => line.line_uuid).sort()).toEqual(linesOf(first).map((line) => line.line_uuid).sort());
      expect(second.total_amount).toBe(first.total_amount);
      return;
    }
    test.skip(true, 'The first three pay runs give no payable line');
  });
});
