// WAIT_FOR_MERGE_TO_REGRESS_SO-3771
// SO-3771: POST batch/compare-with-historical groups lines by beneficiary, not by account. A swapped
// account stays one group with credentials_changed, one-time lines group by account, every line that
// cannot be grouped is counted in unmatched_*, and the old Summary names are still returned.
// Batches are only submitted, never approved, so no money moves. Own batches are cancelled at the end.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');

const runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const createdBatches = [];
let api;
let request;
let accountCounter = 0;

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function okJson(response, label) {
  await expect(response, label).toBeOK();
  return response.json();
}

const cents = (value) => Math.round(Number(value) * 100);
const name = (label) => `qa-SO-3771-${label}-${runId}`;
const nextAccount = () => `62${runId.slice(-6)}${String(++accountCounter).padStart(2, '0')}`;
const eft = (account) => ({ rail: 'eft', bank_identifier: 'fnb', bank_account_number: account });
const oneTime = (label, destination) => ({
  beneficiary: { is_one_time: true, beneficiary: { display_name: name(label) }, destination },
});
const accountsOf = (list) => Object.fromEntries((list || [])
  .map((item) => [item.credentials.bank_account_number, cents(item.amount)]));

async function newBeneficiary(label) {
  const body = await okJson(await api.createBeneficiary({
    display_name: name(label), creator_comment: 'SO-3771 comparison',
  }), 'create beneficiary');
  return body.result.beneficiary.beneficiary_uuid;
}

async function newDestination(beneficiaryUuid, account) {
  const body = await okJson(await api.createBeneficiaryDestination({
    beneficiary_uuid: beneficiaryUuid, ...eft(account),
  }), 'create destination');
  return body.result.destination.destination_uuid;
}

async function newBatch(label, lines, { submit = true } = {}) {
  const created = await okJson(await api.createBatch({
    name: name(label), client_batch_reference: name(label),
  }), `create batch ${label}`);
  const batchUuid = created.result.batch.batch_uuid;
  createdBatches.push({ batchUuid, submit });
  for (const line of lines) {
    await okJson(await api.addBatchDraftLine({
      batch_uuid: batchUuid, reference: 'SO3771', internal_reference: `SO3771 ${runId}`, ...line,
    }), `add line to ${label}`);
  }
  if (submit) {
    // Not forced: an invalid line must fail the setup, not disappear from the batch.
    const submitted = await okJson(await api.submitBatch({ batch_uuid: batchUuid, force_submit: false }), `submit ${label}`);
    expect(submitted.result.batch.status, `${label} is submitted`).toBe('submitted');
  }
  return batchUuid;
}

async function compare(current, historical) {
  const body = await okJson(await api.compareBatchWithHistorical({
    current_batch_uuid: current, historical_batch_uuid: historical,
  }), 'compare');
  const { summary } = body.result;

  // Holds for every comparison: old names mirror the new ones, no line is lost.
  expect(summary, 'beneficiary-level Summary fields').toMatchObject({
    new_beneficiaries: expect.any(Number),
    removed_beneficiaries: expect.any(Number),
    credential_changes: expect.any(Number),
    unmatched_current: { total: expect.any(Number), by_reason: expect.any(Object) },
    unmatched_historical: { total: expect.any(Number), by_reason: expect.any(Object) },
  });
  expect(summary.new_destinations, 'old name new_destinations').toBe(summary.new_beneficiaries);
  expect(summary.removed_destinations, 'old name removed_destinations').toBe(summary.removed_beneficiaries);
  expect(cents(summary.total_new) + cents(summary.unmatched_current.total_amount), 'current side adds up to the batch')
    .toBe(cents(summary.current_batch.total_amount));
  expect(cents(summary.total_old) + cents(summary.unmatched_historical.total_amount), 'historical side adds up to the batch')
    .toBe(cents(summary.historical_batch.total_amount));
  return body.result;
}

test.describe('SO-3771 batch comparison by beneficiary', () => {
  test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3771: creates and submits small test batches. Set ALLOW_MUTATING_BATCH_TESTS=true.');

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(request);
    api.accessToken = env('SO3771_ACCESS_TOKEN');
  });

  test.afterAll(async () => {
    for (const { batchUuid, submit } of createdBatches) {
      const response = submit
        ? await api.cancelBatch({ batch_uuid: batchUuid, reason: 'SO-3771 autotest cleanup' })
        : await api.markBatchDeleted({ batch_uuid: batchUuid });
      if (!response.ok()) console.warn(`cleanup of ${batchUuid}: HTTP ${response.status()}`);
    }
    await request?.dispose();
  });

  test('SO3771-001: account edited in place is one group with the previous account', async () => {
    const [oldAccount, newAccount] = [nextAccount(), nextAccount()];
    const beneficiary = await newBeneficiary('swap');
    const destination = await newDestination(beneficiary, oldAccount);
    const historical = await newBatch('swap-was', [{ destination_uuid: destination, amount: '10.00' }]);
    await okJson(await api.updateBeneficiaryDestination({
      destination_uuid: destination, ...eft(newAccount),
    }), 'edit the account');
    const current = await newBatch('swap-now', [{ destination_uuid: destination, amount: '10.00' }]);

    const result = await compare(current, historical);
    expect(result.only_in_new).toEqual([]);
    expect(result.only_in_historical).toEqual([]);
    expect(result.existing_in_both).toHaveLength(1);
    const [group] = result.existing_in_both;
    expect(group).toMatchObject({
      beneficiary_uuid: beneficiary, credentials_changed: true,
      current_source: 'snapshot', historical_source: 'snapshot',
      credentials: { bank_account_number: newAccount },
      previous_credentials: { bank_account_number: oldAccount },
    });
    expect(accountsOf(group.credentials_list)).toEqual({ [newAccount]: 1000 });
    expect(accountsOf(group.previous_credentials_list)).toEqual({ [oldAccount]: 1000 });
    expect(result.summary).toMatchObject({
      credential_changes: 1, amount_changes: 0, new_beneficiaries: 0, removed_beneficiaries: 0,
    });
  });

  test('SO3771-002: money moved between two accounts is visible per account', async () => {
    const [a, b] = [nextAccount(), nextAccount()];
    const beneficiary = await newBeneficiary('netting');
    const destinationA = await newDestination(beneficiary, a);
    const destinationB = await newDestination(beneficiary, b);
    const lines = (amountA, amountB) => [
      { destination_uuid: destinationA, amount: amountA }, { destination_uuid: destinationB, amount: amountB },
    ];
    const historical = await newBatch('netting-was', lines('50.00', '10.00'));
    const current = await newBatch('netting-now', lines('10.00', '50.00'));

    const result = await compare(current, historical);
    expect(result.existing_in_both).toHaveLength(1);
    const [group] = result.existing_in_both;
    expect(group.current_batch_lines).toHaveLength(2);
    expect(accountsOf(group.credentials_list)).toEqual({ [a]: 1000, [b]: 5000 });
    // The ticket promises both per-account lists. Known bug on the epic stand (22.12.2026): with the same
    // account set the API drops previous_credentials_list, so the last check fails until the fix.
    expect(group.credentials_changed).toBe(false);
    expect(result.summary).toMatchObject({ credential_changes: 0, amount_changes: 0 });
    expect(accountsOf(group.previous_credentials_list), 'old per-account split').toEqual({ [a]: 5000, [b]: 1000 });
  });

  test('SO3771-003: one-time lines group by account and do not merge with each other', async () => {
    const [shared, removed, added] = [nextAccount(), nextAccount(), nextAccount()];
    const historical = await newBatch('onetime-was', [
      { amount: '10.00', ...oneTime('ot-shared', eft(shared)) },
      { amount: '11.00', ...oneTime('ot-removed', eft(removed)) },
    ]);
    const current = await newBatch('onetime-now', [
      { amount: '12.00', ...oneTime('ot-shared', eft(shared)) },
      { amount: '13.00', ...oneTime('ot-added', eft(added)) },
    ]);

    const result = await compare(current, historical);
    expect(result.existing_in_both.map((g) => g.credentials.bank_account_number)).toEqual([shared]);
    expect(result.existing_in_both[0]).toMatchObject({ credentials_changed: false });
    expect(cents(result.existing_in_both[0].amount_change)).toBe(200);
    expect(result.only_in_new.map((g) => g.credentials.bank_account_number)).toEqual([added]);
    expect(result.only_in_historical.map((g) => g.credentials.bank_account_number)).toEqual([removed]);
    expect(result.summary).toMatchObject({
      new_beneficiaries: 1, removed_beneficiaries: 1, amount_changes: 1, credential_changes: 0,
    });
  });

  test('SO3771-004: one-time payee entered into the catalogue later stays one group', async () => {
    const account = nextAccount();
    const historical = await newBatch('late-was', [{ amount: '10.00', ...oneTime('late', eft(account)) }]);
    const destination = await newDestination(await newBeneficiary('late'), account);
    const current = await newBatch('late-now', [{ destination_uuid: destination, amount: '10.00' }]);

    const result = await compare(current, historical);
    expect(result.existing_in_both).toHaveLength(1);
    expect(result.existing_in_both[0].credentials_changed).toBe(false);
    expect(result.only_in_new).toEqual([]);
    expect(result.only_in_historical).toEqual([]);
  });

  test('SO3771-005: draft against snapshot, bad rows and an employee card are counted', async () => {
    const account = nextAccount();
    const destination = await newDestination(await newBeneficiary('draft'), account);
    const historical = await newBatch('draft-was', [{ destination_uuid: destination, amount: '10.00' }]);
    const draft = await newBatch('draft-now', [{ destination_uuid: destination, amount: '10.00' }], { submit: false });

    const employees = await api.listEmployeeCustomers({ card_status: 'active', limit: 20, offset: 0 });
    const customer = (employees.result?.list || []).find((item) => item.customer_uuid);
    expect(customer, 'the organisation has an employee with an active card').toBeTruthy();
    await okJson(await api.addBatchDraftLine({
      batch_uuid: draft, customer_uuid: customer.customer_uuid, amount: '50.00', reference: 'SO3771',
    }), 'add employee card line');

    // The API refuses a bad amount on add, only a file can bring such a row in.
    const header = 'beneficiary_name,rail,bank_account_number,bank_identifier,bank_branch_code,payshap_id,phone_number,solmate_recipient_id,payroll_id,amount,reference,create_beneficiary';
    const csv = [header,
      `${name('bad-amount')},eft,${nextAccount()},First National Bank,,,,,,abc,SO3771,false`,
      `${name('bad-bank')},eft,${nextAccount()},No Such Bank,,,,,,15.00,SO3771,false`,
    ].join('\n');
    await okJson(await api.uploadBatchFile({
      batchUuid: draft, file: { name: `${name('rows')}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv) },
    }), 'upload csv');
    // CSV files are processed by an asynchronous scheduler (about once per minute).
    // Give it two cycles; the exact four-row assertion must still hold.
    await expect.poll(async () => (await api.getBatchByUuid(draft)).result.batch.draft_line_items?.length,
      { timeout: 120_000, intervals: [2_000] }).toBe(4);

    // The batch total of a draft is not checked here: whether it includes bad rows is a batch rule.
    const { result } = await okJson(await api.compareBatchWithHistorical({
      current_batch_uuid: draft, historical_batch_uuid: historical,
    }), 'compare draft');
    expect(result.existing_in_both).toHaveLength(1);
    expect(result.existing_in_both[0]).toMatchObject({
      current_source: 'draft_inline', historical_source: 'snapshot', credentials_changed: false,
    });
    expect(result.only_in_new).toEqual([]);
    expect(result.summary.amount_changes).toBe(0);
    expect(result.summary.unmatched_current).toMatchObject({
      total: 3, by_reason: { employee_card: 1, invalid_draft_amount: 1, draft_line_not_valid: 1 },
    });
    // Known bug on the epic stand (22.12.2026): the bad-bank row comes as invalid_draft_amount with 0.
    const byReason = result.summary.unmatched_current.amount_by_reason;
    expect(cents(byReason.employee_card)).toBe(5000);
    expect(cents(byReason.invalid_draft_amount)).toBe(0);
    expect(cents(byReason.draft_line_not_valid)).toBe(1500);
  });

  test('SO3771-006: history without a snapshot is reported as live_fallback', async () => {
    const legacy = process.env.SO3771_LEGACY_BATCH_UUID;
    test.skip(!legacy, 'Set SO3771_LEGACY_BATCH_UUID: a batch executed before the epic (no payment_snapshot).');
    const destination = await newDestination(await newBeneficiary('legacy'), nextAccount());
    const current = await newBatch('legacy-now', [{ destination_uuid: destination, amount: '10.00' }]);
    const result = await compare(current, legacy);
    expect(result.only_in_new.map((g) => g.source)).toEqual(['snapshot']);
    expect(result.only_in_historical.length).toBeGreaterThan(0);
    for (const group of result.only_in_historical) expect(group.source).toBe('live_fallback');
  });

  test('SO3771-007: a draft cannot be the historical side', async () => {
    const line = { amount: '10.00', ...oneTime('neg', eft(nextAccount())) };
    const current = await newBatch('neg-now', [line]);
    const draft = await newBatch('neg-draft', [line], { submit: false });
    const response = await api.compareBatchWithHistorical({ current_batch_uuid: current, historical_batch_uuid: draft });
    expect(response.status()).toBe(400);
  });
});
