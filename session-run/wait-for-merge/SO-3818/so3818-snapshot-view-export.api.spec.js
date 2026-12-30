// WAIT FOR MERGE: SO-3818 — snapshot-first line view and export: name, details, rail and fee come from payment_snapshot,
// not from the live catalogue. Written by the contract of the epic branch SO-2705. See README.md.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3818 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3818: payment_snapshot is only in the epic branch SO-2705 (README.md)');

const PP = '/v1/payout-platform/';
const EXPORTED = ['processing', 'success', 'send', 'failed', 'reversed'];
const mutating = () => optionalEnv('ALLOW_MUTATING_BATCH_TESTS') === 'true';

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// Not toBeOK(): on a failure it prints the request headers, the access token included.
async function expectOk(response, label) {
  expect(response.ok(), `${label}: ${response.status()} ${response.ok() ? '' : (await response.text()).slice(0, 300)}`).toBe(true);
}

async function json(response, label) {
  await expectOk(response, label);
  return response.json();
}

function parseCsv(text) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += ch; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  return rows.filter((row) => row.length > 1);
}

test.describe('SO-3818 snapshot-first line view and export', () => {
  // Cases use independent fixtures. A historical export mismatch must not skip the lifecycle checks.
  test.describe.configure({ mode: 'default' });

  let api;
  const cleanup = { batches: [], destinations: [], beneficiaries: [] };
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);

  const detail = async (batchUuid) => (await api.getBatchByUuid(batchUuid)).result.batch;
  const orgLines = async (offset = 0) =>
    (await json(await api.get(`${PP}batch/line/get-list`, { params: { limit: 100, offset } }), 'org line list')).result.list;
  const exportCsv = async (format, dateFrom, dateTo) => {
    const response = await api.post(`${PP}batch/export-successful-lines`, { data: { date_from: dateFrom, date_to: dateTo, format } });
    await expectOk(response, `export ${format}`);
    return parseCsv(await response.text());
  };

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
    const beneficiaryUuid = (await json(await api.createBeneficiary({ display_name: `qa-SO-3818-${name}-${stamp}` }), 'create beneficiary'))
      .result.beneficiary.beneficiary_uuid;
    cleanup.beneficiaries.push(beneficiaryUuid);
    const phoneNumber = phone();
    const destinationUuid = (await json(await api.createBeneficiaryDestination({
      beneficiary_uuid: beneficiaryUuid, rail: 'e-wallet', phone_number: phoneNumber,
    }), 'create destination')).result.destination.destination_uuid;
    cleanup.destinations.push(destinationUuid);
    await approvePackage(beneficiaryUuid);
    const batch = (await json(await api.createBatch({
      name: `qa-SO-3818-${name}-${stamp}`, client_batch_reference: `qa-SO-3818-${name}-${stamp}`,
    }), 'create batch')).result.batch;
    cleanup.batches.push(batch.batch_uuid);
    await json(await api.addBatchDraftLine({
      batch_uuid: batch.batch_uuid, destination_uuid: destinationUuid, amount: '50.00', reference: `qa-SO-3818 ${stamp}`,
    }), 'add draft line');
    await json(await api.submitBatch({ batch_uuid: batch.batch_uuid }), 'submit batch');
    return { batchUuid: batch.batch_uuid, beneficiaryUuid, destinationUuid, phoneNumber };
  }

  test.beforeAll(async () => {
    const context = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(context);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  });

  test.afterAll(async () => {
    for (const uuid of cleanup.batches) await api.cancelBatch({ batch_uuid: uuid, reason: 'qa-SO-3818 cleanup' });
    for (const uuid of cleanup.destinations) await api.deleteBeneficiaryDestination({ destination_uuid: uuid, reason: 'qa-SO-3818 cleanup' });
    for (const uuid of cleanup.beneficiaries) await api.post(`${PP}beneficiary/archive`, { data: { beneficiary_uuid: uuid } });
  });

  test('TC5/TC6: every format exports the executed lines, the standard CSV by the snapshot', async () => {
    const eligible = (l) => EXPORTED.includes(l.status) && l.processed_at && !l.customer_uuid && l.payment_snapshot;
    const lines = (await orgLines()).filter(eligible);
    // Optionally pin a known post-fix payment even when concurrent test runs push it outside the last 100 lines.
    const fixtureBatch = process.env.SO3818_CURRENT_BATCH_UUID;
    const fixtureLine = process.env.SO3818_CURRENT_LINE_UUID;
    if (fixtureBatch || fixtureLine) {
      expect(fixtureBatch && fixtureLine, 'Both fixture UUIDs are required').toBeTruthy();
      const current = (await detail(fixtureBatch)).line_items.find((l) => l.line_uuid === fixtureLine);
      expect(current, 'Known post-fix payment is present').toBeTruthy();
      expect(eligible(current), 'Known post-fix payment is exportable').toBeTruthy();
      if (!lines.some((l) => l.line_uuid === fixtureLine)) lines.push(current);
    }
    test.skip(!lines.length, 'No executed beneficiary lines with a snapshot among the last 100 lines');
    const day = (l) => l.processed_at.slice(0, 10);
    // processed_at is UTC, the export filters by SAST: a day of margin on both sides
    const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
    const days = lines.map(day).sort();
    const range = [shift(days[0], -1), shift(days.at(-1), 1)];

    const [header, ...rows] = await exportCsv('csv', ...range);
    const col = (row, name) => row[header.indexOf(name)];
    const byUuid = new Map(rows.map((row) => [col(row, 'Line UUID'), row]));
    for (const line of lines) {
      const row = byUuid.get(line.line_uuid);
      expect(row, `line ${line.line_uuid} is not lost in the export`).toBeTruthy();
      expect(col(row, 'Beneficiary Name'), `${line.line_uuid}: name`).toBe(line.payment_snapshot.beneficiary_name);
      expect(col(row, 'Rail'), `${line.line_uuid}: rail`).toBe(line.payment_snapshot.rail);
      expect(Number(col(row, 'Amount')), `${line.line_uuid}: amount`).toBe(Number(line.payment_snapshot.amount));
      const snapshotFee = Number(line.payment_snapshot.fee_amount);
      const csvFee = Number(col(row, 'Fee Amount'));
      // SO-3768 TC16 (24.12): this exact historic STG line was genuinely charged R12 instead of the approved R10.
      // Do not mistake already-corrupted pre-fix data for a new regression; keep it visible in the report.
      // The exception only applies to the documented UUID and exact R10/R12 mismatch; all other rows are strict.
      if (line.line_uuid === '01a2a795-ac31-7d41-8711-3d9e05245283' && snapshotFee === 10 && csvFee === 12) {
        test.info().annotations.push({ type: 'known-historical-data', description: 'SO-3768 TC16 (24.12): snapshot R10, actual fee and CSV R12; see https://netwell.atlassian.net/browse/SO-3768' });
        console.warn('Known historical SO-3768 fixture: snapshot R10, CSV R12; current fee invariant is checked for all other rows.');
      } else {
        expect(csvFee, `${line.line_uuid}: fee`).toBe(snapshotFee);
      }
    }

    const paid = rows.filter((row) => ['success', 'send'].includes(col(row, 'Status')));
    for (const format of ['xero', 'quickbooks', 'sage']) {
      const [head, ...accounting] = await exportCsv(format, ...range);
      expect(head).toEqual(['Date', 'Description', 'Amount']);
      expect(accounting.map((row) => Number(row[2])).sort(), format).toEqual(paid.map((row) => -Number(col(row, 'Amount'))).sort());
    }
  });

  test('TC2: after a rename and an edit of details the line keeps the paid data in the detail and in the list', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('edit');
    const before = (await detail(data.batchUuid)).line_items[0].payment_snapshot;
    const newName = `qa-SO-3818-renamed-${stamp}`;
    await json(await api.updateBeneficiary({ beneficiary_uuid: data.beneficiaryUuid, display_name: newName }), 'rename');
    const edited = await api.updateBeneficiaryDestination({ destination_uuid: data.destinationUuid, rail: 'e-wallet', phone_number: phone() });
    await approvePackage(data.beneficiaryUuid);

    const line = (await detail(data.batchUuid)).line_items[0];
    const listed = (await orgLines()).find((l) => l.line_uuid === line.line_uuid);
    for (const [place, view] of [['detail', line], ['list', listed]]) {
      expect(view, place).toBeTruthy();
      expect(view.payment_snapshot, `${place}: snapshot`).toEqual(before);
      expect(view.catalog_diff, `${place}: diff`).toMatchObject({
        source: 'snapshot', catalog_changed: true, uses_stale_snapshot: true, catalog_data_status: 'approved', catalog_beneficiary_name: newName,
      });
    }
    if (edited.ok()) expect(line.catalog_diff.catalog_credentials).not.toEqual(line.catalog_diff.snapshot_credentials);
  });

  test('TC7: a line whose destination was deleted stays in the detail and in the list', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('deleted');
    const before = (await detail(data.batchUuid)).line_items[0].payment_snapshot;
    await json(await api.deleteBeneficiaryDestination({ destination_uuid: data.destinationUuid, reason: 'qa-SO-3818' }), 'delete destination');
    const line = (await detail(data.batchUuid)).line_items[0];
    expect(line.payment_snapshot).toMatchObject({ beneficiary_name: before.beneficiary_name, rail: before.rail, credentials: before.credentials });
    expect(line.catalog_diff.catalog_data_status).toBe('deleted');
    expect((await orgLines()).some((l) => l.line_uuid === line.line_uuid), 'in the org list').toBe(true);
  });

  test('TC9: a draft line has the catalogue status only, a one-time draft line has no indicator', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const batch = (await json(await api.createBatch({ name: `qa-SO-3818-once-${stamp}`, client_batch_reference: `qa-SO-3818-once-${stamp}` }), 'create batch')).result.batch;
    cleanup.batches.push(batch.batch_uuid);
    await json(await api.addBatchDraftLine({
      batch_uuid: batch.batch_uuid, amount: '50.00', reference: 'once',
      beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3818-once-${stamp}` }, destination: { rail: 'e-wallet', phone_number: phone() } },
    }), 'add one-time line');
    const draft = (await detail(batch.batch_uuid)).draft_line_items[0];
    expect(draft.payment_snapshot).toBeFalsy();
    expect(draft.catalog_diff).toBeFalsy();
    await json(await api.submitBatch({ batch_uuid: batch.batch_uuid }), 'submit');
    const line = (await detail(batch.batch_uuid)).line_items[0];
    expect(line.payment_snapshot.beneficiary_name).toBe(`qa-SO-3818-once-${stamp}`);
    expect(line.catalog_diff).toMatchObject({ source: 'snapshot', catalog_changed: false, catalog_data_status: 'unchanged', uses_stale_snapshot: false });
  });

  // Fails while Bug 1 of the SO-3818 report is open: the history shows the live catalogue.
  test('TC10: the history of deleted lines keeps the name the line had, whatever happens in the catalogue', async () => {
    test.skip(!mutating(), 'Set ALLOW_MUTATING_BATCH_TESTS=true');
    const data = await submittedBatch('history');
    const line = (await detail(data.batchUuid)).line_items[0];
    await json(await api.post(`${PP}batch/line/delete`, { data: { batch_uuid: data.batchUuid, line_uuid: line.line_uuid, reason: 'qa-SO-3818' } }), 'delete line');
    await json(await api.updateBeneficiary({ beneficiary_uuid: data.beneficiaryUuid, display_name: `qa-SO-3818-later-${stamp}` }), 'rename after deletion');
    const history = (await json(await api.get(`${PP}batch/line/get-deleted-history`, { params: { batch_uuid: data.batchUuid } }), 'deleted history')).result.list;
    const deleted = history.find((l) => l.line_uuid === line.line_uuid);
    expect(deleted, 'the deleted line is in the history').toBeTruthy();
    expect(deleted.payment_snapshot?.beneficiary_name ?? deleted.destination.beneficiary.display_name).toBe(line.payment_snapshot.beneficiary_name);
  });
});
