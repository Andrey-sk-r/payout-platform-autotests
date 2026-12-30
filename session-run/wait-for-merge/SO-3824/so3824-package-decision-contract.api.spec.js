// WAIT FOR MERGE: SO-3824 — contract of beneficiary/approve and beneficiary/reject, and the deprecated
// destination-change-status that has to keep working. The code is in the epic branch SO-2705. See README.md.
// The logic of the package itself is covered by ../SO-3823.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3824 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3824: the epic SO-2705 is not in master yet (README.md)');

const B = '/v1/payout-platform/beneficiary';
const NO_UUID = '00000000-0000-4000-8000-000000003824';
const OLD_VERSION = '2026-01-01 00:00:00';
const STAMP = Date.now().toString().slice(-7);

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// One test with steps: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3824: contract of the package decision and of the deprecated route', async ({ playwright }) => {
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
  if (!process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = (await ok('/v1/payout-platform/auth/switch-organisation', {
    organisation_uuid: requiredEnv('SOLMATE_ORGANISATION_UUID'),
  })).access_token;

  const created = [];
  let accountNo = 0;
  const read = async (uuid) => {
    const response = await api.get(`${B}/get-details?beneficiary_uuid=${uuid}`);
    expect(response.status(), 'get-details').toBe(200);
    return (await response.json()).result.beneficiary.beneficiary;
  };
  const addDestination = (uuid) => ok(`${B}/create-destination`, {
    beneficiary_uuid: uuid, rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655',
    bank_account_number: String(Number(`62${STAMP}00`) + accountNo++),
  });
  const create = async (label) => {
    const { beneficiary } = await ok(`${B}/create`, {
      display_name: `qa-SO-3824-${label}-${STAMP}`, creator_comment: 'SO-3824',
    });
    created.push(beneficiary.beneficiary_uuid);
    await addDestination(beneficiary.beneficiary_uuid);
    return beneficiary.beneficiary_uuid;
  };
  const packageOf = (b) => ({
    beneficiary_uuid: b.beneficiary_uuid,
    updated_at: b.updated_at,
    document_uuid_list: [], // This fixture has no documents.
    destinations: b.destinations.filter((d) => d.status === 'pending')
      .map((d) => ({ destination_uuid: d.destination_uuid, updated_at: d.updated_at })),
  });
  const single = (b, status, extra = {}) => ({
    destination_uuid: b.destinations[0].destination_uuid, updated_at: b.destinations[0].updated_at, status, ...extra,
  });
  const refused = async (route, data, { code, sub, field }) => {
    const { status, body } = await post(`${B}/${route}`, data);
    const label = `${route} ${JSON.stringify(data)}`;
    expect.soft(status, label).toBe(400);
    expect.soft(body.error?.code, label).toBe(code);
    if (sub) expect.soft(body.error?.sub_code, label).toBe(sub);
    if (field) expect.soft(body.error?.field, label).toBe(field);
  };
  const outcome = (b) => ({
    status: b.status, name: [b.is_name_pending_approval, b.is_name_rejected],
    destinations: b.destinations.map((d) => [d.status, d.changed_status_reason || '']),
  });

  try {
    await test.step('required fields, versions, unknown uuid', async () => {
      const uuid = await create('contract');
      const before = await read(uuid);
      const body = { ...packageOf(before), reason: 'valid reason' };
      const empty = (field) => ({ code: 'should_not_be_empty', field });
      const changed = { code: 'operation_not_allowed', sub: 'beneficiary_package_changed_since_review' };
      for (const route of ['approve', 'reject']) {
        await refused(route, {}, empty('beneficiary_uuid'));
        // Missing document review is independently rejected; [] is valid for this document-free fixture.
        await refused(route, { ...body, document_uuid_list: undefined }, empty('document_uuid_list'));
        await refused(route, { ...body, updated_at: undefined }, empty('updated_at'));
        await refused(route, { ...body, updated_at: 'yesterday' }, { code: 'invalid_format', field: 'updated_at' });
        await refused(route, { ...body, destinations: [{ updated_at: OLD_VERSION }] }, empty('destinations.destination_uuid'));
        await refused(route, { ...body, destinations: [{ destination_uuid: NO_UUID }] }, empty('destinations.updated_at'));
        await refused(route, { ...body, destinations: undefined }, changed);
        await refused(route, { ...body, updated_at: OLD_VERSION }, changed);
        await refused(route, { ...body, destinations: [{ ...body.destinations[0], updated_at: OLD_VERSION }] },
          { code: 'operation_not_allowed', sub: 'destination_changed_since_review' });
        await refused(route, { ...body, beneficiary_uuid: NO_UUID }, { code: 'not_found' });
        await refused(route, { ...body, beneficiary_uuid: 'not-a-uuid' }, { code: 'not_found' });
        await refused(route, { ...body, destinations: [{ destination_uuid: NO_UUID, updated_at: before.updated_at }] }, { code: 'not_found' });
        await refused(route, { ...body, reason: 'ab' }, { code: 'invalid_value', field: 'reason' });
        const get = await api.get(`${B}/${route}`);
        expect.soft((await get.json()).error?.code, `GET ${route}`).toBe('method_not_allowed');
      }
      await refused('reject', { ...body, reason: undefined }, empty('reason'));
      expect(await read(uuid), 'refused requests write nothing').toEqual(before);

      // No OTP in the body: the package is decided without a code. The answer is the full beneficiary.
      const result = await ok(`${B}/approve`, packageOf(before));
      expect(result).toMatchObject({
        destinations_processed: 1, name_decided: false, beneficiary: { beneficiary: { beneficiary_uuid: uuid, status: 'approved' } },
      });
      await refused('approve', packageOf(await read(uuid)), { code: 'not_allowed' });
    });

    await test.step('parallel approve and reject: exactly one wins', async () => {
      const uuid = await create('race');
      const body = packageOf(await read(uuid));
      const [approve, reject] = await Promise.all([
        post(`${B}/approve`, body), post(`${B}/reject`, { ...body, reason: 'race' }),
      ]);
      expect([approve.status, reject.status].sort()).toEqual([200, 400]);
      expect((await read(uuid)).status).toBe(approve.status === 200 ? 'approved' : 'rejected');
    });

    await test.step('the deprecated route works and ends as the package decision does', async () => {
      for (const [route, status, extra] of [['approve', 'approved', {}], ['reject', 'rejected', { reason: 'wrong account' }]]) {
        const viaPackage = await create(`package-${status}`);
        const viaOld = await create(`old-${status}`);
        await ok(`${B}/${route}`, { ...packageOf(await read(viaPackage)), ...extra });
        const reviewed = await read(viaOld);
        await refused('destination-change-status', { ...single(reviewed, status, extra), updated_at: OLD_VERSION },
          { code: 'operation_not_allowed', sub: 'destination_changed_since_review' });
        await ok(`${B}/destination-change-status`, single(reviewed, status, extra));
        expect(outcome(await read(viaOld)), status).toEqual(outcome(await read(viaPackage)));
      }
    });
  } finally {
    for (const uuid of created) {
      for (const d of (await read(uuid)).destinations || []) {
        await post(`${B}/destination/delete-destination`, { destination_uuid: d.destination_uuid, reason: 'SO-3824 cleanup' });
      }
      const { status, body } = await post(`${B}/archive`, { beneficiary_uuid: uuid });
      expect.soft(status, `archive ${uuid}: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
  }
});
