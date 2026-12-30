// WAIT FOR MERGE: SO-4055 — submit and resubmit check the amount against the rail the details have now, not
// the one the line was written on. The code is in the epic branch SO-2705, not in master. See README.md.
const { test, expect } = require('@playwright/test');
const { randomInt } = require('node:crypto');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4055 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4055: the epic SO-2705 is not in master yet (README.md)');

const P = '/v1/payout-platform';
const B = `${P}/beneficiary`;
const STAMP = Date.now().toString().slice(-7);

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const digits = () => String(randomInt(1_000_000, 9_999_999));
const bank = (rail) => ({ rail, bank_identifier: 'fnb', bank_account_number: `62${digits()}77` });
const eft = () => bank('eft');
const rtc = () => bank('rtc');
const wallet = () => ({ rail: 'e-wallet', phone_number: `2761${digits()}` });
const payshap = () => ({ rail: 'payshap', payshap_id: `+27-61${digits()}` });
const card = () => ({ rail: 'solmate_card', solmate_recipient_id: `2761${digits()}` }); // no amount limit

// ref, amount, rail the line is written on, rail after the edit, the refusal, the amount that passes
const LINES = [
  ['EW-STEP', '15.00', eft, wallet, 'Amount must be a multiple of 10 Rand for eWallet payments', '20.00'],
  ['EW-OVER', '4010.00', eft, wallet, 'Amount cannot exceed 4000.00 for eWallet payments', '4000.00'],
  ['EW-MAX', '4000.00', eft, wallet],
  ['PS-OVER', '50000.01', eft, payshap, 'Amount cannot exceed 50000.00 for PayShap payments', '50000.00'],
  ['PS-MAX', '50000.00', eft, payshap],
  ['EFT-OVER', '5000000.01', card, eft, 'Amount cannot exceed 5000000.00 for EFT payments', '5000000.00'],
  ['EFT-MAX', '5000000.00', card, eft],
  ['RTC-OVER', '5000000.01', card, rtc, 'Amount cannot exceed 5000000.00 for RTC payments', '5000000.00'],
  ['RTC-MAX', '5000000.00', eft, rtc],
];

// One test with steps: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-4055: submit and resubmit check the amount rules of the rail', async ({ playwright }) => {
  test.setTimeout(300_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const post = async (path, data) => {
    const response = await api.post(path, { data });
    return { status: response.status(), body: await response.json() };
  };
  const ok = async (path, data) => {
    const { status, body } = await post(path, data);
    expect(status, `${path}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok(`${P}/auth/switch-organisation`, {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const beneficiaries = [];
  const batches = [];
  const read = async (uuid) => (await api.getBatchByUuid(uuid, { include_items: true })).result.batch;
  const newBatch = async (label) => {
    const name = `qa-SO-4055-${label}-${STAMP}`;
    const { batch } = await ok(`${P}/batch/create`, { name, client_batch_reference: name });
    batches.push(batch.batch_uuid);
    return batch.batch_uuid;
  };
  const submit = (batch, force = false) => ok(`${P}/batch/status/submit`, { batch_uuid: batch, force_submit: force });
  const giveBack = (batch) => ok(`${P}/batch/status/return-for-edit`, { batch_uuid: batch, reason: 'SO-4055' });

  // Lines are written on the first rail, `beforeEdit` runs, then the never-approved details change the rail
  const prepare = async (label, beforeEdit = async () => {}) => {
    const batch = await newBatch(label);
    const destinations = {};
    for (const [reference, amount, from] of LINES) {
      const { beneficiary } = await ok(`${B}/create`, {
        display_name: `qa-SO-4055-${label}-${reference}-${STAMP}`, creator_comment: 'SO-4055',
      });
      beneficiaries.push(beneficiary.beneficiary_uuid);
      const { destination } = await ok(`${B}/create-destination`, { beneficiary_uuid: beneficiary.beneficiary_uuid, ...from() });
      destinations[reference] = destination.destination_uuid;
      await ok(`${P}/batch/draft-line/add`, { batch_uuid: batch, destination_uuid: destination.destination_uuid, amount, reference });
    }
    await beforeEdit(batch);
    for (const [reference, , , to] of LINES) {
      await ok(`${B}/update-destination`, { destination_uuid: destinations[reference], ...to() });
    }
    return { batch, destinations };
  };

  const expectRefused = async (batch, force = false) => {
    const before = await read(batch);
    const items = before.line_items?.length ? before.line_items : before.draft_line_items;
    const refs = Object.fromEntries(items.map((line) => [line.line_uuid, line.reference]));
    const result = await submit(batch, force);
    expect(result.submit_status).toBe('error');
    expect(Object.fromEntries(result.validation_errors.map((e) => [refs[e.line_uuid], e.error_message])))
      .toEqual(Object.fromEntries(LINES.filter((l) => l[4]).map((l) => [l[0], l[4]])));
    expect(await read(batch), 'a refusal writes nothing').toEqual(before);
  };

  const fixAndSubmit = async ({ batch, destinations }, updatePath) => {
    const before = await read(batch);
    const items = before.line_items?.length ? before.line_items : before.draft_line_items;
    for (const [reference, , , , error, amount] of LINES) {
      if (!error) continue;
      const line = items.find((item) => item.reference === reference);
      await ok(updatePath, { line_uuid: line.line_uuid, destination_uuid: destinations[reference], amount, reference });
    }
    expect((await submit(batch)).submit_status).toBe('success');
    const after = await read(batch);
    expect(after.status).toBe('submitted');
    for (const [reference, amount, , to, , fixed] of LINES) {
      const line = after.line_items.find((item) => item.reference === reference);
      expect(Number(line.amount), reference).toBe(Number(fixed || amount));
      expect(line.payment_snapshot.rail, reference).toBe(to().rail);
    }
  };

  try {
    await test.step('resubmit after the rail changed', async () => {
      const prepared = await prepare('resubmit', async (batch) => {
        expect((await submit(batch)).submit_status).toBe('success');
        await giveBack(batch);
      });
      await expectRefused(prepared.batch);
      await expectRefused(prepared.batch, true);
      await fixAndSubmit(prepared, `${P}/batch/line/update`);
    });

    await test.step('first submit of a draft after the rail changed', async () => {
      const prepared = await prepare('draft');
      await expectRefused(prepared.batch);
      await fixAndSubmit(prepared, `${P}/batch/draft-line/update`);
    });

    await test.step('one-time lines follow the same rules (fails until SO-5610 is fixed)', async () => {
      for (const [reference, amount, , to, error] of LINES.filter((l) => l[4])) {
        const batch = await newBatch(`one-time-${reference}`);
        const { status } = await post(`${P}/batch/draft-line/add`, {
          batch_uuid: batch, amount, reference,
          beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-4055-one-time-${STAMP}` }, destination: to() },
        });
        if (status !== 200) continue; // refused already when the line is written
        const result = await submit(batch);
        expect.soft(result.submit_status, `${reference}: first submit`).toBe('error');
        if (result.submit_status !== 'success') continue;
        await giveBack(batch);
        const again = await submit(batch);
        expect.soft(again.validation_errors?.map((e) => e.error_message), `${reference}: resubmit`).toEqual([error]);
      }
    });
  } finally {
    // Lines go first: a beneficiary with a line in a deleted batch cannot be archived (SO-5523)
    for (const batch of batches) {
      if ((await read(batch)).status === 'submitted') await giveBack(batch);
      for (const line of (await read(batch)).line_items || []) {
        await post(`${P}/batch/line/delete`, { line_uuid: line.line_uuid, reason: 'SO-4055 cleanup' });
      }
      const { status, body } = await post(`${P}/batch/status/mark-deleted`, { batch_uuid: batch, reason: 'SO-4055 cleanup' });
      expect.soft(status, `delete batch: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
    for (const uuid of beneficiaries) {
      const { beneficiary: full } = (await api.getBeneficiaryDetails(uuid)).result;
      for (const d of full.beneficiary.destinations || []) {
        await post(`${B}/destination/delete-destination`, { destination_uuid: d.destination_uuid, reason: 'SO-4055 cleanup' });
      }
      const { status, body } = await post(`${B}/archive`, { beneficiary_uuid: uuid });
      expect.soft(status, `archive ${uuid}: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
  }
});
