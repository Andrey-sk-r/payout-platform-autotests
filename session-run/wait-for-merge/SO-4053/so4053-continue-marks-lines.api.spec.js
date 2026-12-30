// WAIT FOR MERGE: SO-4053 — Continue of a batch in insufficient_balance moves the lines whose payment
// details are not approved to marked_for_edit and pays the rest. The code is in the epic branch SO-2705.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const mutating = process.env.ALLOW_MUTATING_BATCH_TESTS === 'true';
const WAIT = 'WAIT_FOR_MERGE_TO_REGRESS_SO-4053: the epic SO-2705 is not in master yet (README.md)';
const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const STAMP = Date.now().toString().slice(-7);
const LINE_LIMIT = 5_000_000; // EFT limit per line
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);
const sast = (ms) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');

let api;
const post = async (path, data) => {
  const response = await api.post(path, { data });
  return { status: response.status(), body: await response.json() };
};
const ok = async (path, data) => {
  const { status, body } = await post(path, data);
  expect(status, `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
  return body.result;
};
const batchOf = async (uuid) => (await api.getBatchByUuid(uuid, { include_items: true })).result.batch;
const linesOf = async (uuid) => Object.fromEntries((await batchOf(uuid)).line_items.map((l) => [l.reference, l]));
const mark = (line, reason) => post(`${P}/batch/line/mark-for-edit`, { line_uuid: line.line_uuid, reason });
const unmark = (line) => post(`${P}/batch/line/cancel-mark-for-edit`, { line_uuid: line.line_uuid });
const statuses = (results) => results.map((r) => r.status).sort();
const createBatch = async (label, extra = {}) => (await ok(`${P}/batch/create`, {
  name: `qa-SO-4053-${label}-${STAMP}`, client_batch_reference: `qa-SO-4053-${label}`, ...extra,
})).batch.batch_uuid;

// One login per worker: the email OTP may be requested once in 6 minutes.
test.beforeAll(async ({ playwright }) => {
  if (!mutating || (process.env.RUN_SO4053 !== 'true' && process.env.RUN_SO4053_CONTINUE !== 'true')) return;
  api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;
});

test('SO-4053: a mark and its cancel are serialised and keep the batch totals', async () => {
  test.skip(process.env.RUN_SO4053 !== 'true' || !mutating, WAIT);
  const batch = await createBatch('mark');
  try {
    for (const i of [1, 2, 3]) {
      await ok(`${P}/batch/draft-line/add`, {
        batch_uuid: batch, reference: `M${i}`, amount: '10.00',
        beneficiary: {
          is_one_time: true,
          beneficiary: { display_name: `qa-SO-4053-M${i}-${STAMP}` },
          destination: { rail: 'eft', bank_identifier: 'fnb', bank_account_number: `62${STAMP}0${i}` },
        },
      });
    }
    expect((await ok(`${P}/batch/status/submit`, { batch_uuid: batch, force_submit: false })).submit_status).toBe('success');
    const { total_amount: total, total_fee_amount: fee } = await batchOf(batch);
    const { M1, M2, M3 } = await linesOf(batch);

    for (const reason of ['reason A', 'reason B']) {
      expect((await mark(M1, reason)).status).toBe(200);
      expect((await linesOf(batch)).M1).toMatchObject({ status: 'marked_for_edit', changed_status_reason: reason });
    }
    expect(statuses(await Promise.all(['X-1', 'Y-1', 'Z-1'].map((r) => mark(M2, r))))).toEqual([200, 200, 200]);
    expect((await linesOf(batch)).M2.status).toBe('marked_for_edit');

    expect((await unmark(M1)).status).toBe(200);
    expect(await unmark(M1)).toMatchObject({ status: 400, body: { error: { code: 'not_allowed' } } });
    expect(statuses(await Promise.all([1, 2, 3].map(() => unmark(M2)))), 'one cancel wins').toEqual([200, 400, 400]);
    expect(await linesOf(batch)).toMatchObject({
      M1: { status: 'queued', changed_status_reason: '' }, M2: { status: 'queued' }, M3: { status: 'queued' },
    });
    expect(await batchOf(batch)).toMatchObject({ status: 'submitted', total_amount: total, total_fee_amount: fee });

    expect((await mark(M3, 'before return')).status).toBe(200);
    await ok(`${P}/batch/status/return-for-edit`, { batch_uuid: batch, reason: 'SO-4053' });
    expect(await unmark(M3), 'not in returned_for_edit').toMatchObject({ status: 400, body: { error: { code: 'not_allowed' } } });
  } finally {
    await post(`${P}/batch/status/return-for-edit`, { batch_uuid: batch, reason: 'SO-4053 cleanup' });
    for (const line of (await batchOf(batch)).line_items || []) {
      await post(`${P}/batch/line/delete`, { line_uuid: line.line_uuid, reason: 'SO-4053 cleanup' });
    }
    expect.soft((await post(`${P}/batch/status/mark-deleted`, { batch_uuid: batch, reason: 'SO-4053 cleanup' })).status).toBe(200);
  }
});

// Pays R10 + fee on a provider mock. Nobody may top the organisation up while it runs.
test('SO-4053: Continue after insufficient balance', async () => {
  test.skip(process.env.RUN_SO4053_CONTINUE !== 'true' || !mutating, WAIT);
  const balanceOf = async () => Number((await api.getDashboard()).result.dashboard.tenant_account.available_balance);
  const balance = await balanceOf();
  const bigCount = Math.floor(balance / LINE_LIMIT) + 2;
  test.skip(bigCount > 40, `The balance ${balance} needs ${bigCount} lines to exceed`);

  const people = {};
  let accountNo = 10;
  const bank = () => ({
    rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: `62${STAMP}${accountNo++}`,
  });
  const live = async (key) => (await api.getBeneficiaryDetails(people[key].uuid)).result.beneficiary.beneficiary.destinations[0];
  const decide = async (key) => {
    const d = await live(key);
    await ok(`${B}/destination-change-status`, { destination_uuid: d.destination_uuid, status: 'approved', updated_at: d.updated_at });
  };
  const edit = async (key, details = bank()) => {
    await sleep(1100); // the version has second precision
    await ok(`${B}/update-destination`, { destination_uuid: people[key].destination, ...details });
  };
  const goOn = (batch, choice) => post(`${P}/batch/status/continue-execution`, {
    batch_uuid: batch, ...(choice ? { snapshot_choice: choice } : {}),
  });
  let batch;
  try {
    for (const key of ['X', 'Y', 'Z', 'W']) {
      const { beneficiary } = await ok(`${B}/create`, { display_name: `qa-SO-4053-${key}-${STAMP}`, creator_comment: 'SO-4053' });
      people[key] = { uuid: beneficiary.beneficiary_uuid, details: bank() };
      people[key].destination = (await ok(`${B}/create-destination`, {
        beneficiary_uuid: people[key].uuid, ...people[key].details,
      })).destination.destination_uuid;
      await decide(key);
    }
    const schedule = sast(Date.now() + 15 * 60_000);
    batch = await createBatch('continue', { scheduled_at_sast: schedule });
    const add = (key, reference, amount) => ok(`${P}/batch/draft-line/add`, {
      batch_uuid: batch, destination_uuid: people[key].destination, reference, amount,
    });
    for (let i = 1; i <= bigCount; i += 1) await add('X', `X${i}`, `${LINE_LIMIT}.00`);
    for (const key of ['Y', 'Z', 'W']) await add(key, key, '10.00');
    await ok(`${P}/batch/status/submit`, { batch_uuid: batch, force_submit: false });
    const submitted = await batchOf(batch);
    const totals = { total_amount: submitted.total_amount, total_fee_amount: submitted.total_fee_amount, total_count: bigCount + 3 };

    // Never approve without a launch date: such a batch is paid at once.
    expect(submitted.scheduled_at_sast).toBe(schedule);
    await api.requestBatchApprovalOtp({ batch_uuid: batch });
    const approve = await api.approveBatch({
      batch_uuid: batch, phone_otp: process.env.PLATFORM_APPROVAL_PHONE_OTP || '000000', email_otp: testOtp(),
    });
    expect((await approve.json()).result.approve_status).toBe('success');
    await expect.poll(async () => (await batchOf(batch)).status, { timeout: 20 * 60_000, intervals: [15_000] })
      .toBe('insufficient_balance');

    await test.step('the balance is checked over the payable lines before anything is written', async () => {
      await edit('Y');
      const refused = await goOn(batch);
      expect(refused).toMatchObject({ status: 400, body: { error: { code: 'not_enough_money' } } });
      const all = Object.values(await linesOf(batch));
      expect(all.every((l) => l.status === 'queued'), 'nothing is marked').toBe(true);
    });

    await test.step('nothing payable: two Continue at once mark each line once', async () => {
      for (const key of ['X', 'Z', 'W']) await edit(key);
      const results = await Promise.all([goOn(batch), goOn(batch)]);
      expect(statuses(results)).toEqual([200, 400]);
      const { result } = results.find((r) => r.status === 200).body;
      expect(result.batch).toMatchObject({ status: 'insufficient_balance', ...totals });
      const all = Object.values(await linesOf(batch));
      expect(result.marked_for_edit_lines).toHaveLength(all.length);
      const reason = Object.fromEntries(result.marked_for_edit_lines.map((l) => [l.line_uuid, l.error_message]));
      for (const line of all) {
        expect(line).toMatchObject({ status: 'marked_for_edit', changed_status_reason: reason[line.line_uuid] });
        expect(line.changed_status_reason).toBe("Destination status is 'pending', must be 'approved'");
      }
      expect(await batchOf(batch)).toMatchObject(totals);
    });

    await test.step('pull_from_catalog also marks approved but changed details; two Continue at once pay once', async () => {
      await edit('W', people.W.details);
      for (const key of ['Y', 'Z', 'W']) await decide(key);
      const held = await linesOf(batch);
      expect(await unmark(held.X1), 'X is still pending').toMatchObject({ status: 400, body: { error: { code: 'not_allowed' } } });
      for (const key of ['Y', 'Z', 'W']) expect((await unmark(held[key])).status).toBe(200);
      await edit('Z');

      const before = await balanceOf();
      const results = await Promise.all([goOn(batch, 'pull_from_catalog'), goOn(batch, 'pull_from_catalog')]);
      expect(statuses(results)).toEqual([200, 400]);
      const { result } = results.find((r) => r.status === 200).body;
      expect(result.batch).toMatchObject({ status: 'approved', ...totals });
      const reason = Object.fromEntries(result.marked_for_edit_lines.map((l) => [l.line_uuid, l.error_message]));
      expect(Object.keys(reason).sort()).toEqual([held.Y.line_uuid, held.Z.line_uuid].sort());
      expect(reason[held.Y.line_uuid]).toContain('Payment details changed in the catalogue since the approve');
      expect(reason[held.Z.line_uuid]).toBe("Destination status is 'pending', must be 'approved'");

      await expect.poll(async () => (await batchOf(batch)).status, { timeout: 10 * 60_000, intervals: [15_000] })
        .toBe('completed_partial_failure');
      const closed = await linesOf(batch);
      expect(closed.W.status).toBe('success');
      expect(Object.values(closed).filter((l) => l.operation_uuid), 'one payment').toHaveLength(1);
      expect(Math.round((before - await balanceOf()) * 100)).toBe(Math.round((10 + Number(closed.W.fee_amount)) * 100));
      expect(await batchOf(batch)).toMatchObject(totals);
    });
  } finally {
    if (batch) {
      const { status } = await batchOf(batch);
      if (status === 'approved') await post(`${P}/batch/status/scheduled-cancel`, { batch_uuid: batch, reason: 'SO-4053 cleanup' });
      if (!status.startsWith('completed')) await post(`${P}/batch/status/cancel`, { batch_uuid: batch, reason: 'SO-4053 cleanup' });
    }
    // W stays: a beneficiary with a paid line cannot be archived
    for (const { uuid, destination } of Object.values(people)) {
      await post(`${B}/destination/delete-destination`, { destination_uuid: destination, reason: 'SO-4053 cleanup' });
      await post(`${B}/archive`, { beneficiary_uuid: uuid });
    }
  }
});
