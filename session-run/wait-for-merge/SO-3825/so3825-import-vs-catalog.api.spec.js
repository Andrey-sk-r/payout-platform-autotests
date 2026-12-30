// WAIT FOR MERGE: SO-3825 — an import compared with an edited beneficiary catalogue: a difference waits for a decision,
// a repeat makes no duplicates, the packages of a batch are approved in one call. Needs the SO-2705 epic branch. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3825 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3825: the catalogue review of imports lives in the SO-2705 epic branch (README.md)');
test.skip(optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true', 'Set ALLOW_MUTATING_BATCH_TESTS=true to create draft batches');

const PP = '/v1/payout-platform/';
const REASON = 'SO-3825 autotest';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const linesOf = (batch) => (batch.line_items?.length ? batch.line_items : batch.draft_line_items) || [];
const conflictOf = (line) => (line.validation_errors || []).find((error) => error.code === 'catalog_conflict')?.catalog_conflict;
let sequence = 0;
const unique = () => `${Date.now()}${(sequence += 1)}`;
const phone = () => `2782${unique().slice(-7)}`;

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-3825 import against an edited catalogue', () => {
  test.describe.configure({ timeout: 300_000 });

  let api;
  let batches;
  let beneficiaries;

  const result = async (response, label) => {
    expect(response.ok(), `${label}: ${response.ok() ? '' : await response.text()}`).toBeTruthy();
    return (await response.json()).result;
  };
  const post = async (path, data, label = path) => result(await api.post(`${PP}${path}`, { data }), label);
  const batchOf = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch;
  const newName = () => `qa-SO-3825-${unique()}`;

  const newBatch = async () => {
    const name = newName();
    const { batch } = await post('batch/create', { name, client_batch_reference: name });
    batches.push(batch.batch_uuid);
    return batch.batch_uuid;
  };
  const newBeneficiary = async () => {
    const name = newName();
    const { beneficiary } = await post('beneficiary/create', { display_name: name, creator_comment: REASON });
    beneficiaries.add(beneficiary.beneficiary_uuid);
    return { name, uuid: beneficiary.beneficiary_uuid };
  };
  const detailsOf = async (uuid) => (await result(await api.get(`${PP}beneficiary/destination-list`,
    { params: { beneficiary_uuid: uuid, limit: 100, offset: 0 } }), 'details')).list.filter((item) => item.status !== 'deleted');
  const setStatus = async (uuid, status, reason) => {
    const { destination_uuid: id, updated_at } = (await detailsOf(uuid.beneficiary)).find((item) => item.destination_uuid === uuid.details);
    await post('beneficiary/destination-change-status', { destination_uuid: id, status, updated_at, ...(reason ? { reason } : {}) });
  };
  const addDetails = async (beneficiary, phoneNumber, approve = true) => {
    const { destination } = await post('beneficiary/create-destination',
      { beneficiary_uuid: beneficiary.uuid, rail: 'e-wallet', phone_number: phoneNumber });
    if (approve) await setStatus({ beneficiary: beneficiary.uuid, details: destination.destination_uuid }, 'approved');
    return destination.destination_uuid;
  };
  const deleteDetails = (uuid) => post('beneficiary/destination/delete-destination', { destination_uuid: uuid, reason: REASON });

  // create_beneficiary=1 makes the row permanent: a one-time row never meets the catalogue. A scheduler reads the file
  // about once a minute. `rows` are [name, phone, amount].
  const upload = async (batchUuid, rows, resolution) => {
    const csv = ['beneficiary_name,rail,phone_number,amount,reference,create_beneficiary',
      ...rows.map(([name, number, amount = '10.00']) => `${name},e-wallet,${number},${amount},qa-SO-3825,1`), ''].join('\n');
    return api.post(`${PP}batch/load-csv-file`, { multipart: { batch_uuid: batchUuid,
      ...(resolution ? { catalog_conflict_resolution: resolution } : {}),
      file: { name: 'qa-so-3825.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } } });
  };
  const importRows = async (rows, resolution) => {
    const batchUuid = await newBatch();
    await result(await upload(batchUuid, rows, resolution), 'upload csv');
    let lines = [];
    for (let i = 0; i < 45 && lines.length < rows.length; i += 1) {
      await sleep(2_000);
      lines = linesOf(await batchOf(batchUuid));
    }
    expect(lines, 'every row of the file is a line').toHaveLength(rows.length);
    for (const line of lines) {
      const owner = line.destination?.beneficiary;
      if (owner?.beneficiary_uuid && !owner.is_one_time) beneficiaries.add(owner.beneficiary_uuid);
    }
    return { batchUuid, lines };
  };
  const submit = (batchUuid, force = false) => api.post(`${PP}batch/status/submit`, { data: { batch_uuid: batchUuid, force_submit: force } });
  const approvePackages = (batchUuid) => api.post(`${PP}batch/approve-beneficiary-packages`, { data: { batch_uuid: batchUuid, reason: REASON } });

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  });
  test.beforeEach(() => { batches = []; beneficiaries = new Set(); });
  // Submitted lines block archiving even in a deleted batch (SO-5523), so a refused archive is not a failure here.
  test.afterEach(async () => {
    for (const batchUuid of batches) {
      const { status } = await batchOf(batchUuid);
      if (status === 'submitted') await api.returnBatchForEdit({ batch_uuid: batchUuid, reason: REASON });
      await api.markBatchDeleted({ batch_uuid: batchUuid });
    }
    for (const uuid of beneficiaries) {
      for (const item of await detailsOf(uuid)) await api.deleteBeneficiaryDestination({ destination_uuid: item.destination_uuid, reason: REASON });
      await api.post(`${PP}beneficiary/archive`, { data: { beneficiary_uuid: uuid } });
    }
  });

  test('TC1, TC11: details edited in the catalogue — the old ones wait for a decision, the new ones match', async () => {
    const beneficiary = await newBeneficiary();
    const [oldPhone, newPhone] = [phone(), phone()];
    const saved = await addDetails(beneficiary, oldPhone);
    await post('beneficiary/update-destination', { destination_uuid: saved, rail: 'e-wallet', phone_number: newPhone });
    await setStatus({ beneficiary: beneficiary.uuid, details: saved }, 'approved');

    const [stale, fresh] = await Promise.all([importRows([[beneficiary.name, oldPhone]]), importRows([[beneficiary.name, newPhone]])]);
    expect(conflictOf(stale.lines[0])).toBe('catalog_differs');
    expect(fresh.lines[0].validation_errors || []).toEqual([]);
    expect(fresh.lines[0].destination.destination_uuid).toBe(saved);
    expect(await detailsOf(beneficiary.uuid), 'no second entry').toHaveLength(1);

    const line = stale.lines[0];
    // Use a changed, valid eWallet amount (multiples of R10); test catalogue conflict, not amount validation.
    const edit = await api.post(`${PP}batch/draft-line/update`, { data: { line_uuid: line.line_uuid, amount: '20.00', reference: 'qa-SO-3825',
      beneficiary: { is_one_time: false, beneficiary: { display_name: beneficiary.name }, destination: { rail: 'e-wallet', phone_number: oldPhone } } } });
    expect(edit.ok(), 'an amount edit with the same details is refused').toBeFalsy();
    expect(await edit.text()).toContain('catalog_conflict');
    for (const force of [false, true]) await submit(stale.batchUuid, force);
    const after = await batchOf(stale.batchUuid);
    expect(after.status, 'an undecided row is not sent').toBe('draft');
    expect(conflictOf(linesOf(after)[0]), 'an amount edit decides nothing').toBe('catalog_differs');
  });

  test('TC5, TC6, TC7: a decision for the whole file and a repeated import make no duplicates', async () => {
    const [kept, paid] = [await newBeneficiary(), await newBeneficiary()];
    const saved = await addDetails(kept, phone());
    await addDetails(paid, phone());
    const [keptPhone, paidPhone] = [phone(), phone()];
    const [catalog, file] = await Promise.all([
      importRows([[kept.name, keptPhone], [kept.name, keptPhone, '11.00']], 'use_catalog'),
      importRows([[paid.name, paidPhone], [paid.name, paidPhone, '11.00']], 'use_file')]);
    for (const line of catalog.lines) {
      expect(line.destination.destination_uuid).toBe(saved);
      expect(line.catalog_conflict_decision).toMatchObject({ conflict: 'catalog_differs', resolution: 'use_catalog' });
    }
    expect(await detailsOf(kept.uuid)).toHaveLength(1);
    expect(new Set(file.lines.map((line) => line.destination.destination_uuid)).size, 'one new entry for both rows').toBe(1);
    expect(await detailsOf(paid.uuid)).toHaveLength(2);

    const repeat = await importRows([[paid.name, paidPhone], [paid.name, paidPhone, '11.00']]);
    expect(repeat.lines.map((line) => line.destination.destination_uuid)).toEqual(file.lines.map((line) => line.destination.destination_uuid));
    expect(await detailsOf(paid.uuid), 'the repeat adds nothing').toHaveLength(2);
  });

  test('TC3: details deleted from the catalogue are not re-created by a decision for the whole file', async () => {
    const beneficiary = await newBeneficiary();
    const filePhone = phone();
    await deleteDetails(await addDetails(beneficiary, filePhone));
    const { lines: [line] } = await importRows([[beneficiary.name, filePhone]], 'use_file');
    expect(conflictOf(line)).toBe('catalog_deleted');
    expect(await detailsOf(beneficiary.uuid)).toEqual([]);
  });

  test('TC3b: details an import made, a checker rejected and deleted are not brought back silently (SO-5583)', async () => {
    const row = [newName(), phone()];
    const { lines: [created] } = await importRows([row]);
    const owner = created.destination.beneficiary.beneficiary_uuid;
    await setStatus({ beneficiary: owner, details: created.destination.destination_uuid }, 'rejected', REASON);
    await deleteDetails(created.destination.destination_uuid);
    const { lines: [again] } = await importRows([row]);
    expect.soft(await detailsOf(owner), 'nothing is created without a decision').toEqual([]);
    expect(conflictOf(again)).toBe('catalog_deleted');
  });

  test('TC9, TC10: the packages of a batch are approved at once, details waiting outside the batch are left', async () => {
    const outside = await newBeneficiary();
    const outsideDetails = await addDetails(outside, phone(), false);
    const inside = phone();
    await addDetails(outside, inside, false);
    const { batchUuid, lines } = await importRows([[newName(), phone()], [outside.name, inside]]);
    expect((await approvePackages(batchUuid)).ok(), 'a draft is refused').toBeFalsy();
    await result(await submit(batchUuid), 'submit');

    const first = await result(await approvePackages(batchUuid), 'approve packages');
    expect(first).toMatchObject({ approved_count: 1, skipped_count: 1, package_count: 2 });
    expect(first.skipped[0]).toMatchObject({ beneficiary_uuid: outside.uuid, reason: 'has_pending_outside_batch' });
    const own = lines.map((line) => line.destination.beneficiary.beneficiary_uuid).find((uuid) => uuid !== outside.uuid);
    expect((await detailsOf(own)).map((item) => item.status)).toEqual(['approved']);

    await setStatus({ beneficiary: outside.uuid, details: outsideDetails }, 'approved');
    expect(await result(await approvePackages(batchUuid), 'second call')).toMatchObject({ approved_count: 1, skipped_count: 0 });
    expect(await result(await approvePackages(batchUuid), 'repeat')).toMatchObject({ package_count: 0 });
    expect((await batchOf(batchUuid)).status, 'the batch itself is not approved').toBe('submitted');
  });

  test('TC12: an unknown decision is refused', async () => {
    const response = await upload(await newBatch(), [[newName(), phone()]], 'use_magic');
    expect(response.ok()).toBeFalsy();
    expect(await response.text()).toContain('catalog_conflict_resolution');
  });
});
