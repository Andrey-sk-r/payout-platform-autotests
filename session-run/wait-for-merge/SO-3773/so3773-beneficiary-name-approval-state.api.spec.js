// WAIT FOR MERGE: SO-3773 — a renamed beneficiary waits for approval: status, queue and waiting time.
// The code is in the epic branch SO-2705, not in master. See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3773 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3773: the epic SO-2705 is not in master yet (README.md)');

const V1 = '/v1/payout-platform';
const STAMP = Date.now().toString().slice(-7);
const STATUSES = ['empty', 'pending', 'approved', 'rejected', 'pending_changes'];

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// Timestamps have second precision.
const nextSecond = () => new Promise((resolve) => { setTimeout(resolve, 1100); });

// One test with steps: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3773: approval state of the beneficiary name', async ({ playwright }) => {
  test.setTimeout(300_000);
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  // Reuse a verified, organisation-scoped token for a sequential regression run.
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({
    email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp(),
  });
  const result = async (response, label) => {
    const body = await response.json();
    expect(response.status(), `${label}: ${JSON.stringify(body.error || {})}`).toBe(200);
    return body.result;
  };
  const post = async (route, data) => result(await api.post(`${V1}/${route}`, { data }), route);
  const get = async (route, params) => result(await api.get(`${V1}/${route}`, { params }), route);
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await post('auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const created = [];
  let batchUuid;
  let accountNo = 0;
  const bank = () => ({
    rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655',
    bank_account_number: `62${STAMP}${String(accountNo++).padStart(2, '0')}`,
  });
  const read = async (uuid) => (await get('beneficiary/get-details', { beneficiary_uuid: uuid })).beneficiary.beneficiary;
  const withStatus = (b, status) => (b.destinations || []).filter((d) => d.status === status);
  const packageOf = (b) => ({
    beneficiary_uuid: b.beneficiary_uuid, updated_at: b.updated_at,
    document_uuid_list: [], // This fixture has no documents.
    destinations: withStatus(b, 'pending').map(({ destination_uuid, updated_at }) => ({ destination_uuid, updated_at })),
  });
  const create = async (label) => {
    const uuid = (await post('beneficiary/create', {
      display_name: `qa-SO-3773-${label}-${STAMP}`, creator_comment: 'SO-3773',
    })).beneficiary.beneficiary_uuid;
    created.push(uuid);
    return uuid;
  };
  const add = (uuid) => post('beneficiary/create-destination', { beneficiary_uuid: uuid, ...bank() });
  const approve = async (uuid) => post('beneficiary/approve', packageOf(await read(uuid)));
  const reject = async (uuid) => post('beneficiary/reject', { ...packageOf(await read(uuid)), reason: 'SO-3773 test' });
  const remove = (d) => post('beneficiary/destination/delete-destination', { destination_uuid: d.destination_uuid, reason: 'SO-3773' });
  const save = (b, changes) => post('beneficiary/update', {
    beneficiary_uuid: b.beneficiary_uuid, display_name: b.display_name, creator_comment: b.creator_comment, ...changes,
  });
  const rename = async (uuid) => {
    const b = await read(uuid);
    return save(b, { display_name: `${b.display_name}-r` });
  };
  const editPending = async (uuid, status) => post('beneficiary/update-destination', {
    destination_uuid: withStatus(await read(uuid), status)[0].destination_uuid, ...bank(),
  });
  const waitingSince = async (uuid) => (await get('notification/list')).feed.notifications
    .find((n) => n.beneficiary?.beneficiary_uuid === uuid)?.updated_at;

  try {
    // [name plain, name pending, name rejected]
    const matrix = {
      none: { expected: ['empty', 'pending', 'rejected'], setup: async () => {} },
      approved: { expected: ['approved', 'pending_changes', 'rejected'], setup: async (u) => { await add(u); await approve(u); } },
      pending: { expected: ['pending', 'pending', 'pending'], setup: add, afterReject: add },
      rejected: { expected: ['rejected', 'pending', 'rejected'], setup: async (u) => { await add(u); await reject(u); } },
      deleted: {
        expected: ['empty', 'pending', 'rejected'],
        setup: async (u) => { await add(u); await approve(u); await remove((await read(u)).destinations[0]); },
      },
      approvedPending: {
        expected: ['pending_changes', 'pending_changes', 'pending_changes'],
        setup: async (u) => { await add(u); await approve(u); await add(u); }, afterReject: add,
      },
      approvedRejected: {
        expected: ['approved', 'pending_changes', 'rejected'],
        setup: async (u) => { await add(u); await reject(u); await add(u); await approve(u); },
      },
      editedApproved: {
        expected: ['pending_changes', 'pending_changes', 'pending_changes'],
        setup: async (u) => { await add(u); await approve(u); await editPending(u, 'approved'); },
        afterReject: (u) => editPending(u, 'rejected'),
      },
    };
    for (const [label, { expected, setup, afterReject }] of Object.entries(matrix)) {
      await test.step(`status: ${label}`, async () => {
        const uuid = await create(label);
        const check = async (name, status, flags) => {
          const b = await read(uuid);
          expect.soft([b.status, b.is_name_pending_approval, b.is_name_rejected], `${label}, name ${name}`).toEqual([status, ...flags]);
          const found = [];
          for (const filter of STATUSES) {
            const { list } = await get('beneficiary/beneficiary-list', { display_name: b.display_name, status: filter, limit: 5, offset: 0 });
            if (list.some((x) => x.beneficiary_uuid === uuid)) found.push(filter);
          }
          expect.soft(found, `${label}, name ${name}: list filter`).toEqual([status]);
          expect.soft(Boolean(await waitingSince(uuid)), `${label}, name ${name}: in the queue`).toBe(status.startsWith('pending'));
        };
        await setup(uuid);
        await check('plain', expected[0], [false, false]);
        await rename(uuid);
        await check('pending', expected[1], [true, false]);
        await reject(uuid);
        if (afterReject) await afterReject(uuid);
        await check('rejected', expected[2], [false, true]);
      });
    }

    await test.step('only a new name sends an approved beneficiary to the queue; a rejected one is renamed and approved', async () => {
      const uuid = await create('decide');
      await add(uuid);
      await approve(uuid);
      await save(await read(uuid), { creator_comment: 'edited' });
      await save(await read(uuid), {});
      expect.soft(await read(uuid)).toMatchObject({ status: 'approved', is_name_pending_approval: false });
      await rename(uuid);
      await reject(uuid);
      await rename(uuid);
      expect.soft(await read(uuid)).toMatchObject({ status: 'pending_changes', is_name_pending_approval: true, is_name_rejected: false });
      await approve(uuid);
      expect.soft(await read(uuid)).toMatchObject({ status: 'approved', is_name_pending_approval: false, is_name_rejected: false });
      expect.soft(await waitingSince(uuid)).toBeUndefined();
    });

    // `actions` must leave the waiting time alone.
    const keepsWaitingTime = async (uuid, label, actions) => {
      const since = await waitingSince(uuid);
      expect(since, `${label}: in the queue`).toBeTruthy();
      for (const [name, action] of Object.entries(actions)) {
        await nextSecond();
        await action(await read(uuid));
        expect.soft(await waitingSince(uuid), `${label}: ${name}`).toBe(since);
      }
      return since;
    };

    await test.step('waiting time: a pending destination', async () => {
      const uuid = await create('since-destination');
      await add(uuid);
      await approve(uuid);
      await add(uuid);
      const since = await keepsWaitingTime(uuid, 'pending destination', {
        comment: (b) => save(b, { creator_comment: 'edited' }),
        'approved destination deleted': (b) => remove(withStatus(b, 'approved')[0]),
      });
      await nextSecond();
      await add(uuid);
      expect.soft(await waitingSince(uuid) > since, 'a new pending destination moves it').toBe(true);
    });

    // Fails until SO-5534 is fixed.
    await test.step('waiting time: only the name', async () => {
      const uuid = await create('since-name');
      await add(uuid);
      await add(uuid);
      await approve(uuid);
      await rename(uuid);
      await keepsWaitingTime(uuid, 'only the name', {
        comment: (b) => save(b, { creator_comment: 'edited' }),
        'saved without changes': (b) => save(b, {}),
        'approved destination deleted': (b) => remove(withStatus(b, 'approved')[0]),
      });
    });

    await test.step('a rename after the submit does not change the snapshot', async () => {
      const uuid = await create('snapshot');
      await add(uuid);
      await approve(uuid);
      const before = await read(uuid);
      const name = `qa-SO-3773-batch-${STAMP}`;
      batchUuid = (await post('batch/create', {
        name, client_batch_reference: name,
        scheduled_at_sast: `${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} 10:00:00`,
      })).batch.batch_uuid;
      await post('batch/draft-line/add', {
        batch_uuid: batchUuid, destination_uuid: before.destinations[0].destination_uuid, amount: '1.00', reference: 'SO3773',
      });
      await post('batch/status/submit', { batch_uuid: batchUuid });
      await rename(uuid);
      const [line] = (await get('batch/get-by-uuid', { batch_uuid: batchUuid, include_items: true })).batch.line_items;
      expect.soft(line.payment_snapshot.beneficiary_name).toBe(before.display_name);
      expect.soft(line.catalog_diff.catalog_changed).toBe(true);
    });
  } finally {
    const cleanup = async (route, data) => {
      const response = await api.post(`${V1}/${route}`, { data });
      expect.soft(response.status(), `cleanup ${route}`).toBe(200);
    };
    if (batchUuid) {
      const { batch } = await get('batch/get-by-uuid', { batch_uuid: batchUuid, include_items: true });
      if (batch.status === 'submitted') {
        await cleanup('batch/status/return-for-edit', { batch_uuid: batchUuid, reason: 'SO-3773 cleanup' });
        // Lines go first: a recipient of a deleted batch cannot be archived (SO-5523).
        for (const line of batch.line_items || []) {
          await cleanup('batch/line/delete', { batch_uuid: batchUuid, line_uuid: line.line_uuid, reason: 'SO-3773 cleanup' });
        }
      }
      await cleanup('batch/status/mark-deleted', { batch_uuid: batchUuid });
    }
    for (const uuid of created) {
      for (const d of (await read(uuid)).destinations || []) {
        await cleanup('beneficiary/destination/delete-destination', { destination_uuid: d.destination_uuid, reason: 'SO-3773 cleanup' });
      }
      await cleanup('beneficiary/archive', { beneficiary_uuid: uuid, is_archived: true });
    }
  }
});
