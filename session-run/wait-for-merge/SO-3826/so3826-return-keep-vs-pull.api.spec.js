// WAIT FOR MERGE: SO-3826 — return-for-edit with snapshot_choice: keep_previously_approved (default) or
// pull_from_catalog, and the refusals of scheduled-cancel. Nothing is approved here. The code is in the epic SO-2705.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const enabled = process.env.RUN_SO3826 === 'true' && process.env.ALLOW_MUTATING_BATCH_TESTS === 'true';
test.skip(!enabled, 'WAIT_FOR_MERGE_TO_REGRESS_SO-3826: the epic SO-2705 is not in master yet (README.md)');

const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const STAMP = Date.now().toString().slice(-7);
const PULL = 'pull_from_catalog';
const KEEP = 'keep_previously_approved';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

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
const giveBack = (batch, extra = {}) => post(`${P}/batch/status/return-for-edit`, { batch_uuid: batch, reason: 'SO-3826', ...extra });
const refusal = (code) => ({ status: 400, body: { error: { code } } });
const account = (line) => line.payment_snapshot.credentials.bank_account_number;
// What a return must not touch in any case, and (with the snapshot) what a keep must not touch.
const money = ({ total_amount, total_fee_amount, total_count }) => ({ total_amount, total_fee_amount, total_count });
const fixed = (l) => [l.reference, l.internal_reference, l.amount, l.fee_amount, l.status];
const frozen = (batch) => batch.line_items.map((l) => [...fixed(l), l.payment_snapshot]);

test('SO-3826: return for edit keeps the reviewed details or pulls the current ones', async ({ playwright }) => {
  api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const people = {};
  const batches = {};
  let accountNo = 10;
  const bank = () => ({
    rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: `62${STAMP}${accountNo++}`,
  });
  const decide = async (key, status) => {
    const { destinations } = (await api.getBeneficiaryDetails(people[key].uuid)).result.beneficiary.beneficiary;
    await ok(`${B}/destination-change-status`, {
      destination_uuid: people[key].destination, status, updated_at: destinations[0].updated_at,
      ...(status === 'rejected' ? { reason: 'SO-3826' } : {}),
    });
  };
  const edit = async (key) => {
    people[key].next = bank();
    await ok(`${B}/update-destination`, { destination_uuid: people[key].destination, ...people[key].next });
  };
  const create = async (label, keys, submit = true) => {
    const { batch } = await ok(`${P}/batch/create`, {
      name: `qa-SO-3826-${label}-${STAMP}`, client_batch_reference: `qa-SO-3826-${label}-${STAMP}`,
    });
    batches[label] = batch.batch_uuid;
    for (const [i, key] of keys.entries()) {
      await ok(`${P}/batch/draft-line/add`, {
        batch_uuid: batch.batch_uuid, destination_uuid: people[key].destination,
        reference: key, internal_reference: `INT ${key}`, amount: `1.1${i}`,
      });
    }
    if (submit) await ok(`${P}/batch/status/submit`, { batch_uuid: batch.batch_uuid, force_submit: false });
  };

  try {
    const all = ['OK', 'PENDING', 'REJECTED', 'DELETED', 'NAME', 'SAME'];
    for (const key of all) {
      const { beneficiary } = await ok(`${B}/create`, { display_name: `qa-SO-3826-${key}-${STAMP}`, creator_comment: 'SO-3826' });
      people[key] = { uuid: beneficiary.beneficiary_uuid, was: bank() };
      people[key].destination = (await ok(`${B}/create-destination`, {
        beneficiary_uuid: people[key].uuid, ...people[key].was,
      })).destination.destination_uuid;
      await decide(key, 'approved');
    }
    await create('draft', ['OK'], false);
    for (const label of ['pull', 'omitted', 'null', 'keep']) await create(label, all);
    for (const label of ['race1', 'race2', 'race3']) await create(label, ['OK', 'NAME']);

    await sleep(1100); // the version has second precision
    for (const key of ['OK', 'PENDING', 'REJECTED']) await edit(key);
    await decide('OK', 'approved');
    await decide('REJECTED', 'rejected');
    await ok(`${B}/destination/delete-destination`, { destination_uuid: people.DELETED.destination, reason: 'SO-3826' });
    const renamed = `qa-SO-3826-RENAMED-${STAMP}`;
    await ok(`${B}/update`, { beneficiary_uuid: people.NAME.uuid, display_name: renamed, creator_comment: 'SO-3826' });

    const scheduledCancel = (batch, choice) => post(`${P}/batch/status/scheduled-cancel`, {
      batch_uuid: batch, reason: 'SO-3826', ...(choice ? { snapshot_choice: choice } : {}),
    });

    await test.step('refusals change nothing', async () => {
      const before = await batchOf(batches.pull);
      for (const choice of ['pull', 'PULL_FROM_CATALOG', 'keep']) {
        expect(await giveBack(batches.pull, { snapshot_choice: choice }), choice).toMatchObject(refusal('invalid_value'));
      }
      expect(await giveBack(batches.draft, { snapshot_choice: PULL })).toMatchObject(refusal('not_allowed'));
      for (const choice of [undefined, KEEP, PULL]) {
        expect(await scheduledCancel(batches.pull, choice), 'submitted').toMatchObject(refusal('not_allowed'));
        expect(await scheduledCancel(batches.draft, choice), 'draft').toMatchObject(refusal('not_allowed'));
      }
      expect(await batchOf(batches.pull)).toEqual(before);
    });

    await test.step('keep is the default and rewrites nothing', async () => {
      for (const [label, extra] of [['omitted', {}], ['null', { snapshot_choice: null }], ['keep', { snapshot_choice: KEEP }]]) {
        const before = await batchOf(batches[label]);
        expect((await giveBack(batches[label], extra)).status, label).toBe(200);
        const after = await batchOf(batches[label]);
        expect(after, label).toMatchObject({ status: 'returned_for_edit', ...money(before) });
        expect(frozen(after), label).toEqual(frozen(before));
      }
    });

    await test.step('pull takes what can be taken and leaves the money alone', async () => {
      const before = await batchOf(batches.pull);
      expect((await giveBack(batches.pull, { snapshot_choice: PULL })).status).toBe(200);
      const after = await batchOf(batches.pull);
      expect(after).toMatchObject({ status: 'returned_for_edit', ...money(before) });
      expect(after.line_items.map(fixed)).toEqual(before.line_items.map(fixed));
      const line = await linesOf(batches.pull);
      expect(account(line.OK)).toBe(people.OK.next.bank_account_number);
      expect(account(line.PENDING), 'a pending edit is taken, the approve waits for it').toBe(people.PENDING.next.bank_account_number);
      expect(line.PENDING.catalog_diff.approve_blocked).toBe(true);
      expect(account(line.REJECTED), 'a rejected edit is not taken').toBe(people.REJECTED.was.bank_account_number);
      expect(account(line.DELETED)).toBe(people.DELETED.was.bank_account_number);
      expect(line.NAME.payment_snapshot.beneficiary_name).toBe(renamed);
      expect(line.SAME.payment_snapshot).toEqual(before.line_items.find((l) => l.reference === 'SAME').payment_snapshot);

      for (const extra of [{}, { snapshot_choice: PULL }]) {
        expect(await giveBack(batches.pull, extra), 'a repeat').toMatchObject(refusal('not_allowed'));
      }
      expect(await scheduledCancel(batches.pull, PULL), 'returned_for_edit').toMatchObject(refusal('not_allowed'));
      expect(await batchOf(batches.pull)).toEqual(after);
    });

    await test.step('ten returns at once: one wins and the lines follow its choice', async () => {
      for (const label of ['race1', 'race2', 'race3']) {
        const choices = Array.from({ length: 10 }, (_, i) => (i % 2 ? PULL : KEEP));
        const results = await Promise.all(choices.map((choice) => giveBack(batches[label], { snapshot_choice: choice })));
        expect(results.filter((r) => r.status === 200), label).toHaveLength(1);
        for (const r of results.filter((x) => x.status !== 200)) {
          expect(['not_allowed', 'operation_not_allowed']).toContain(r.body.error.code);
        }
        const pulled = choices[results.findIndex((r) => r.status === 200)] === PULL;
        const line = await linesOf(batches[label]);
        expect(account(line.OK), label).toBe((pulled ? people.OK.next : people.OK.was).bank_account_number);
        expect(line.NAME.payment_snapshot.beneficiary_name === renamed, label).toBe(pulled);
      }
    });
  } finally {
    for (const [label, uuid] of Object.entries(batches)) {
      if (label !== 'draft') {
        await giveBack(uuid);
        for (const l of (await batchOf(uuid)).line_items || []) {
          await post(`${P}/batch/line/delete`, { line_uuid: l.line_uuid, reason: 'SO-3826 cleanup' });
        }
      }
      expect.soft((await post(`${P}/batch/status/mark-deleted`, { batch_uuid: uuid, reason: 'SO-3826 cleanup' })).status, label).toBe(200);
    }
    for (const { uuid, destination } of Object.values(people)) {
      if (destination) await post(`${B}/destination/delete-destination`, { destination_uuid: destination, reason: 'SO-3826 cleanup' });
      await post(`${B}/archive`, { beneficiary_uuid: uuid });
    }
  }
});
