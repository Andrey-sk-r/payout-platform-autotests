// WAIT FOR MERGE: SO-3827 — batch/update tells "schedule not sent" from "cleared" and "set", so a rename
// keeps the launch date. The code is in the epic branch SO-2705, not in master. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3827 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3827: the epic SO-2705 is not in master yet (README.md)');

const B = '/v1/payout-platform/batch';
const STAMP = Date.now().toString().slice(-7);
const NAME = `qa-SO-3827-${STAMP}`;

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const future = (days) => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)} 10:00:00`;

test('SO-3827: a rename keeps the schedule, null clears it, a value sets it', async ({ playwright }) => {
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
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok('/v1/payout-platform/auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const [first, second, third] = [future(30), future(35), future(40)];
  const { batch: created } = await ok(`${B}/create`, { name: NAME, scheduled_at_sast: first });
  const batch = { batch_uuid: created.batch_uuid };
  const read = async () => (await api.getBatchByUuid(created.batch_uuid, { include_items: true })).result.batch;
  const expectBatch = async (status, name, schedule, label) => {
    const current = await read();
    expect({
      status: current.status, name: current.name,
      schedule: current.scheduled_at_sast || '', previous: current.previous_scheduled_at_sast || '',
    }, label).toEqual({ status, name, schedule, previous: '' });
  };

  try {
    await ok(`${B}/draft-line/add`, {
      ...batch, amount: '10.00', reference: 'SO3827',
      beneficiary: {
        is_one_time: true, beneficiary: { display_name: `${NAME}-once` },
        destination: { rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: `62${STAMP}01` },
      },
    });

    const checkUpdates = async (status) => {
      const steps = [
        ['not sent, same name', NAME, undefined, first],
        ['not sent, renamed', `${NAME}-1`, undefined, first],
        ['value, same name', `${NAME}-1`, second, second],
        ['value, renamed', `${NAME}-2`, third, third],
        ['null, same name', `${NAME}-2`, null, ''],
        ['not sent after null, renamed', `${NAME}-3`, undefined, ''],
        ['value again', NAME, first, first],
        ['null, renamed', `${NAME}-4`, null, ''],
        ['value again', NAME, first, first],
        ['empty string', NAME, '', ''],
        ['value again', NAME, first, first],
      ];
      for (const [label, name, sent, expected] of steps) {
        // An undefined value is dropped from the JSON: the field is not sent
        const { batch: updated } = await ok(`${B}/update`, { ...batch, name, scheduled_at_sast: sent });
        expect(updated.scheduled_at_sast || '', `${status}, ${label}: response`).toBe(expected);
        await expectBatch(status, name, expected, `${status}, ${label}`);
      }
    };

    await test.step('draft', () => checkUpdates('draft'));

    await test.step('a refused update keeps the schedule', async () => {
      const malformed = [first.replace(' ', 'T'), first.slice(0, 16), first.slice(0, 10), '2027-02-30 10:00:00', `${first}Z`, 'tomorrow'];
      for (const value of malformed) {
        for (const [path, body] of [['update', { ...batch, name: `${NAME}-bad` }], ['create', { name: `${NAME}-bad` }]]) {
          const { status, body: answer } = await post(`${B}/${path}`, { ...body, scheduled_at_sast: value });
          expect.soft(status, `${path} ${value}`).toBe(400);
          expect.soft(answer.error, `${path} ${value}`).toMatchObject({ code: 'invalid_format', field: 'scheduled_at_sast' });
        }
      }
      const { status, body } = await post(`${B}/update`, { ...batch, name: '', scheduled_at_sast: null });
      expect(status).toBe(400);
      expect(body.error).toMatchObject({ field: 'name' });
      await expectBatch('draft', NAME, first, 'nothing written');
    });

    const submit = async () => {
      expect((await ok(`${B}/status/submit`, { ...batch, force_submit: true })).submit_status).toBe('success');
      await expectBatch('submitted', NAME, first, 'submit keeps the schedule');
    };
    await test.step('submitted', async () => {
      await submit();
      await checkUpdates('submitted');
    });
    await test.step('a return from submitted keeps the schedule', async () => {
      await ok(`${B}/status/return-for-edit`, { ...batch, reason: 'SO-3827' });
      await expectBatch('returned_for_edit', NAME, first, 'return keeps the schedule');
      await checkUpdates('returned_for_edit');
      await submit();
    });
  } finally {
    const current = await read();
    if (current.status === 'submitted') await post(`${B}/status/return-for-edit`, { ...batch, reason: 'SO-3827 cleanup' });
    for (const line of current.line_items || []) await post(`${B}/line/delete`, { line_uuid: line.line_uuid, reason: 'SO-3827 cleanup' });
    const { status, body } = await post(`${B}/status/mark-deleted`, { ...batch, reason: 'SO-3827 cleanup' });
    expect.soft(status, `delete batch: ${JSON.stringify(body.error || {})}`).toBe(200);
  }
});
