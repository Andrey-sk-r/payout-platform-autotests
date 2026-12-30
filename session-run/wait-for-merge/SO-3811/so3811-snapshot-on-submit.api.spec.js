// WAIT_FOR_MERGE_TO_REGRESS_SO-3811
// SO-3811: the submit of a draft freezes a full payment snapshot on every line, one-time lines included,
// from the catalogue as it is at the submit; a double submit is processed once. Needs the SO-2705 epic branch.
// No approve: nothing is paid. Data is named qa-SO-3811-… and removed after every test.
const { randomInt } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const PP = '/v1/payout-platform/';
const REASON = 'SO-3811 autotest';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const digits = (length) => Array.from({ length }, () => randomInt(10)).join('');
const bank = (rail) => ({ rail, bank_identifier: 'fnb', bank_account_number: `62${digits(9)}` });
const DETAILS = {
  eft: () => bank('eft'),
  rtc: () => bank('rtc'),
  payshap: () => ({ rail: 'payshap', payshap_id: `+27-82${digits(7)}` }),
  'e-wallet': () => ({ rail: 'e-wallet', phone_number: `2780000${digits(4)}` }),
};
const RAILS = Object.keys(DETAILS);
const ID_FIELD = { eft: 'bank_account_number', rtc: 'bank_account_number', payshap: 'payshap_id', 'e-wallet': 'phone_number' };
const onlyDigits = (value) => String(value ?? '').replace(/\D/g, '');
const cents = (value) => Math.round(Number(value) * 100);

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-3811 payment snapshot on submit', () => {
  test.skip(process.env.RUN_SO3811 !== 'true' || optionalEnv('ALLOW_MUTATING_BATCH_TESTS') !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3811: lives only in the epic branch of SO-2705. Set RUN_SO3811=true and ALLOW_MUTATING_BATCH_TESTS=true.');

  let request;
  let api;
  let batches;
  let beneficiaries;
  let sequence = 0;
  const newName = (label) => `qa-SO-3811-${label}-${Date.now()}${(sequence += 1)}`;

  const post = (path, data) => api.post(`${PP}${path}`, { data });
  const ok = async (response, label) => {
    expect(response.ok(), `${label}: ${response.ok() ? '' : await response.text()}`).toBe(true);
    return (await response.json()).result;
  };
  const send = async (path, data) => ok(await post(path, data), path);
  const batchOf = async (uuid) => (await api.getBatchByUuid(uuid)).result.batch;
  const byReference = (batch) => Object.fromEntries((batch.line_items || []).map((line) => [line.reference, line]));
  const submit = (batchUuid, force = false) => post('batch/status/submit', { batch_uuid: batchUuid, force_submit: force });

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    // Asked without a token, before any login: a stand without the epic answers route_not_found
    const probe = await (await request.post(`${PP}batch/line/refresh-snapshot`, { data: {} })).json();
    test.skip(probe.error?.sub_code === 'route_not_found', 'The SO-2705 epic is not deployed on this stand');
    api = new PayoutApiClient(request);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else {
      await api.loginWithOtp({
        email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: emailOtp(),
      });
    }
  });
  test.beforeEach(() => { batches = []; beneficiaries = new Set(); });
  // The lines go before the batch: a line left in a deleted batch keeps its beneficiary from being archived (SO-5523)
  test.afterEach(async () => {
    for (const batchUuid of batches) {
      const batch = await batchOf(batchUuid);
      if (batch.status === 'submitted') await post('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: REASON });
      for (const line of batch.line_items || []) await post('batch/line/delete', { line_uuid: line.line_uuid, reason: REASON });
      for (const line of batch.draft_line_items || []) await post('batch/draft-line/delete', { line_uuid: line.line_uuid });
      const removed = await post('batch/status/mark-deleted', { batch_uuid: batchUuid, reason: REASON });
      expect.soft(removed.ok(), `cleanup: batch ${batchUuid}`).toBe(true);
    }
    for (const uuid of beneficiaries) {
      for (const item of (await detailsOf(uuid)).filter(({ status }) => status !== 'deleted')) {
        await post('beneficiary/destination/delete-destination', { destination_uuid: item.destination_uuid, reason: REASON });
      }
      await post('beneficiary/archive', { beneficiary_uuid: uuid });
    }
  });
  test.afterAll(async () => { await request?.dispose(); });

  async function detailsOf(uuid) {
    const response = await api.get(`${PP}beneficiary/destination-list`, { params: { beneficiary_uuid: uuid, limit: 100, offset: 0 } });
    return (await ok(response, 'destination-list')).list;
  }
  async function setStatus(saved, status) {
    const { updated_at } = (await detailsOf(saved.uuid)).find((item) => item.destination_uuid === saved.destination);
    await send('beneficiary/destination-change-status', {
      destination_uuid: saved.destination, status, updated_at, ...(status === 'rejected' ? { reason: REASON } : {}),
    });
  }
  async function saveBeneficiary(label, details, approve = true) {
    const name = newName(label);
    const { beneficiary } = await send('beneficiary/create', { display_name: name, creator_comment: REASON });
    const uuid = beneficiary.beneficiary_uuid;
    beneficiaries.add(uuid);
    const { destination } = await send('beneficiary/create-destination', { beneficiary_uuid: uuid, ...details });
    const saved = { name, uuid, destination: destination.destination_uuid, details };
    if (approve) await setStatus(saved, 'approved');
    return saved;
  }
  async function edit(saved, details) {
    await send('beneficiary/update-destination', { destination_uuid: saved.destination, ...details });
    saved.details = details;
  }
  async function newBatch(label) {
    const name = newName(label);
    const { batch } = await send('batch/create', { name, client_batch_reference: name });
    batches.push(batch.batch_uuid);
    return batch.batch_uuid;
  }
  const addSaved = (batchUuid, reference, saved, amount = '20.00') => send('batch/draft-line/add', {
    batch_uuid: batchUuid, reference, amount, destination_uuid: saved.destination,
  });
  async function addOneTime(batchUuid, reference, rail, amount = '30.00') {
    const payee = { name: newName('one-time'), details: DETAILS[rail]() };
    await send('batch/draft-line/add', {
      batch_uuid: batchUuid, reference, amount,
      beneficiary: { is_one_time: true, beneficiary: { display_name: payee.name }, destination: payee.details },
    });
    return payee;
  }
  function expectSnapshot(line, payee, status) {
    const { rail } = payee.details;
    const snapshot = line.payment_snapshot;
    expect(snapshot, `${line.reference}: snapshot`).toMatchObject({
      stage: 'submit', rail, beneficiary_name: payee.name, destination_status_at_snapshot: status,
      amount: line.amount, fee_amount: line.fee_amount,
    });
    expect(snapshot.taken_at, `${line.reference}: taken_at`).toBeTruthy();
    expect(onlyDigits(snapshot.credentials[ID_FIELD[rail]]), `${line.reference}: details`).toBe(onlyDigits(payee.details[ID_FIELD[rail]]));
    // Only the fields of the line's own rail are frozen
    for (const field of new Set(Object.values(ID_FIELD))) {
      if (field !== ID_FIELD[rail]) expect(snapshot.credentials[field] || '', `${line.reference}: ${field}`).toBe('');
    }
  }
  function expectTotals(batch) {
    const sum = (field) => batch.line_items.reduce((total, line) => total + cents(line[field]), 0);
    expect(cents(batch.total_amount)).toBe(sum('amount'));
    expect(cents(batch.total_fee_amount)).toBe(sum('fee_amount'));
    expect(cents(batch.grand_total)).toBe(sum('amount') + sum('fee_amount'));
  }

  test('SO3811-001: saved and one-time lines of every rail get the full snapshot', async () => {
    const batchUuid = await newBatch('rails');
    const payees = {};
    for (const rail of RAILS) {
      payees[`saved ${rail}`] = await saveBeneficiary(rail, DETAILS[rail]());
      await addSaved(batchUuid, `saved ${rail}`, payees[`saved ${rail}`]);
      payees[`once ${rail}`] = await addOneTime(batchUuid, `once ${rail}`, rail);
    }
    await ok(await submit(batchUuid), 'submit');
    const batch = await batchOf(batchUuid);
    expect(batch.status).toBe('submitted');
    const lines = byReference(batch);
    expect(Object.keys(lines).sort()).toEqual(Object.keys(payees).sort());
    for (const [reference, payee] of Object.entries(payees)) {
      expectSnapshot(lines[reference], payee, reference.startsWith('once') ? 'one_time' : 'approved');
    }
    expectTotals(batch);
  });

  test('SO3811-002: one-time rows of a CSV file get the payment details in the snapshot', async () => {
    const batchUuid = await newBatch('csv');
    const payees = Object.fromEntries(RAILS.map((rail) => [`csv ${rail}`, { name: newName('csv'), details: DETAILS[rail]() }]));
    const csv = ['beneficiary_name,rail,bank_account_number,bank_identifier,phone_number,payshap_id,amount,reference,create_beneficiary',
      ...Object.entries(payees).map(([reference, { name, details: d }]) => [name, d.rail, d.bank_account_number, d.bank_identifier,
        d.phone_number, d.payshap_id, '20.00', reference, 0].map((value) => value ?? '').join(',')), ''].join('\n');
    await ok(await api.uploadBatchFile({
      batchUuid, file: { name: 'qa-so-3811.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
    }), 'upload csv');
    // A scheduler reads the file about once a minute
    await expect.poll(async () => ((await batchOf(batchUuid)).draft_line_items || []).length, { timeout: 120_000, intervals: [2_000] })
      .toBe(RAILS.length);
    await ok(await submit(batchUuid), 'submit');
    const lines = byReference(await batchOf(batchUuid));
    for (const [reference, payee] of Object.entries(payees)) expectSnapshot(lines[reference], payee, 'one_time');
  });

  test('SO3811-003: the snapshot holds the catalogue as of the submit, a later change does not reach it', async () => {
    const edited = await saveBeneficiary('edited', DETAILS.eft());
    const moved = await saveBeneficiary('moved', DETAILS.eft(), false);
    const renamed = await saveBeneficiary('renamed', DETAILS.rtc());
    const batchUuid = await newBatch('fresh');
    for (const [reference, saved] of Object.entries({ edited, moved, renamed })) await addSaved(batchUuid, reference, saved);
    const draftFee = cents((await batchOf(batchUuid)).total_fee_amount);

    await edit(edited, DETAILS.eft());
    await setStatus(edited, 'approved');
    // Never approved, so the rail may change in place; the fee cached on the draft line is the one of EFT
    await edit(moved, DETAILS['e-wallet']());
    renamed.name = `${renamed.name} new`;
    await send('beneficiary/update', { beneficiary_uuid: renamed.uuid, display_name: renamed.name, creator_comment: REASON });

    await ok(await submit(batchUuid), 'submit');
    const batch = await batchOf(batchUuid);
    const frozen = byReference(batch);
    expectSnapshot(frozen.edited, edited, 'approved');
    expectSnapshot(frozen.moved, moved, 'pending');
    expectSnapshot(frozen.renamed, renamed, 'approved');
    expect(cents(batch.total_fee_amount), 'the fee follows the rail').not.toBe(draftFee);
    expectTotals(batch);

    await edit(edited, DETAILS.eft());
    await send('beneficiary/update', { beneficiary_uuid: renamed.uuid, display_name: `${renamed.name} 2`, creator_comment: REASON });
    await send('beneficiary/destination/delete-destination', { destination_uuid: moved.destination, reason: REASON });
    const after = await batchOf(batchUuid);
    for (const [reference, line] of Object.entries(byReference(after))) {
      expect(line.payment_snapshot, reference).toEqual(frozen[reference].payment_snapshot);
      expect(line.fee_amount, reference).toBe(frozen[reference].fee_amount);
    }
    expect(after.grand_total).toBe(batch.grand_total);
  });

  test('SO3811-004: parallel submits of a draft and of a returned batch are processed once', async () => {
    const saved = await saveBeneficiary('double', DETAILS.eft());
    const batchUuid = await newBatch('double');
    await addSaved(batchUuid, 'saved', saved);
    const once = await addOneTime(batchUuid, 'once', 'rtc');
    let previous;
    for (const stage of ['draft', 'returned for edit']) {
      const responses = await Promise.all(Array.from({ length: 5 }, () => submit(batchUuid)));
      expect(responses.filter((response) => response.ok()), `${stage}: one submit wins`).toHaveLength(1);
      for (const response of responses.filter((item) => !item.ok())) {
        expect(response.status(), stage).toBeLessThan(500);
        expect(['operation_not_allowed', 'not_allowed'], stage).toContain((await response.json()).error?.code);
      }
      const batch = await batchOf(batchUuid);
      expect(batch.status, stage).toBe('submitted');
      expect(batch.line_items, `${stage}: lines are not doubled`).toHaveLength(2);
      expectTotals(batch);
      const lines = byReference(batch);
      expectSnapshot(lines.saved, saved, 'approved');
      expectSnapshot(lines.once, once, 'one_time');
      if (previous) expect(batch.grand_total).toBe(previous.grand_total);
      previous = batch;
      if (stage === 'draft') {
        await send('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: REASON });
        await sleep(1_000);
      }
    }
  });

  test('SO3811-005: an invalid line stops the submit, force_submit drops it and freezes the rest', async () => {
    const good = await saveBeneficiary('good', DETAILS.eft());
    const bad = await saveBeneficiary('bad', DETAILS.eft());
    const [batchUuid, onlyBad] = [await newBatch('force'), await newBatch('only-bad')];
    await addSaved(batchUuid, 'good', good);
    const once = await addOneTime(batchUuid, 'once', 'e-wallet');
    await addSaved(batchUuid, 'bad', bad, '40.00');
    await addSaved(onlyBad, 'bad', bad, '40.00');
    await setStatus(bad, 'rejected');

    const refused = await ok(await submit(batchUuid), 'submit without force');
    expect(refused.validation_errors).toHaveLength(1);
    const draft = await batchOf(batchUuid);
    expect(draft.status).toBe('draft');
    expect(draft.draft_line_items).toHaveLength(3);

    await ok(await submit(batchUuid, true), 'force submit');
    const batch = await batchOf(batchUuid);
    const lines = byReference(batch);
    expect(Object.keys(lines).sort()).toEqual(['good', 'once']);
    expectSnapshot(lines.good, good, 'approved');
    expectSnapshot(lines.once, once, 'one_time');
    expectTotals(batch);

    expect((await submit(onlyBad, true)).ok(), 'nothing valid to submit').toBe(false);
    expect((await batchOf(onlyBad)).status).toBe('draft');
  });

  test('SO3811-006: an employee card line is submitted without a snapshot, also after a return', async () => {
    const { list } = (await api.listEmployeeCustomers({ limit: 100 })).result;
    const employee = list.find((item) => item.card?.status === 'active' && !item.is_all_cards_blocked);
    test.skip(!employee, 'No employee with an active card in the organisation');
    const batchUuid = await newBatch('employee-card');
    // R50 is the minimum of the rail
    await send('batch/draft-line/add', { batch_uuid: batchUuid, reference: 'card', amount: '50.00', customer_uuid: employee.customer_uuid });
    const once = await addOneTime(batchUuid, 'once', 'rtc');
    const cardFee = cents((await batchOf(batchUuid)).draft_line_items.find((line) => line.reference === 'card').fee_amount);
    for (const stage of ['draft', 'returned for edit']) {
      await ok(await submit(batchUuid), `submit: ${stage}`);
      const batch = await batchOf(batchUuid);
      expect(batch.status, stage).toBe('submitted');
      const lines = byReference(batch);
      expect(Object.keys(lines).sort(), stage).toEqual(['card', 'once']);
      expect(lines.card.customer_uuid, stage).toBe(employee.customer_uuid);
      expect(lines.card.payment_snapshot ?? null, `${stage}: no snapshot by design`).toBeNull();
      expect(cents(lines.card.fee_amount), `${stage}: fee`).toBe(cardFee);
      expectSnapshot(lines.once, once, 'one_time');
      expectTotals(batch);
      if (stage === 'draft') await send('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: REASON });
    }
  });
});
