// WAIT FOR MERGE: SO-3823 — a checker decides on the beneficiary package (name + destinations + documents)
// as a whole and only on the version they reviewed. The code is in the epic branch SO-2705, not in master.
// See README.md.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3823 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3823: the epic SO-2705 is not in master yet (README.md)');

const B = '/v1/payout-platform/beneficiary';
const NO_UUID = '00000000-0000-4000-8000-000000003823';
const STAMP = Date.now().toString().slice(-7);

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

// The package version has second precision: an edit has to land in a later second than the review.
const nextSecond = () => new Promise((resolve) => { setTimeout(resolve, 1100); });

// One test with steps: a failed test restarts the worker, and a second login has to wait 6 minutes.
test('SO-3823: approve and reject the beneficiary package', async ({ playwright }) => {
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
  const bank = () => ({
    rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655',
    bank_account_number: String(Number(`62${STAMP}00`) + accountNo++),
  });
  const getJson = async (path) => {
    const response = await api.get(path);
    expect(response.status(), path).toBe(200);
    return (await response.json()).result;
  };
  const read = async (uuid) => {
    const full = (await getJson(`${B}/get-details?beneficiary_uuid=${uuid}`)).beneficiary;
    return { ...full.beneficiary, documents: full.documents };
  };
  const addDestination = (uuid) => ok(`${B}/create-destination`, { beneficiary_uuid: uuid, ...bank() });
  const editDestination = (destinationUuid) => ok(`${B}/update-destination`, { destination_uuid: destinationUuid, ...bank() });
  const rename = (uuid, label) => ok(`${B}/update`, {
    beneficiary_uuid: uuid, display_name: `qa-SO-3823-${label}-${STAMP}`, creator_comment: 'SO-3823',
  });
  const packageOf = (b) => ({
    beneficiary_uuid: b.beneficiary_uuid,
    updated_at: b.updated_at,
    // Decide the exact reviewed document set, including the uploaded document when present.
    document_uuid_list: (b.documents || []).map((document) => document.document_uuid),
    destinations: (b.destinations || []).filter((d) => d.status === 'pending')
      .map((d) => ({ destination_uuid: d.destination_uuid, updated_at: d.updated_at })),
  });
  const create = async (label, destinations) => {
    const { beneficiary } = await ok(`${B}/create`, {
      display_name: `qa-SO-3823-${label}-${STAMP}`, creator_comment: 'SO-3823',
    });
    created.push(beneficiary.beneficiary_uuid);
    for (let i = 0; i < destinations; i += 1) await addDestination(beneficiary.beneficiary_uuid);
    return beneficiary.beneficiary_uuid;
  };
  const statuses = (b) => b.destinations.map((d) => d.status);
  const refused = async (action, data, message, field) => {
    const { status, body } = await post(`${B}/${action}`, data);
    expect.soft(status, `${action}: ${message}`).toBe(400);
    expect.soft(JSON.stringify(body.error || {}), action).toMatch(message);
    if (field) expect.soft(body.error?.field, action).toBe(field);
  };

  try {
    await test.step('approve the whole package, a partial one is refused', async () => {
      const uuid = await create('approve', 2);
      await rename(uuid, 'approve-renamed');
      const reviewed = await read(uuid);
      expect(reviewed).toMatchObject({ status: 'pending', is_name_pending_approval: true });
      const body = packageOf(reviewed);
      const partial = { ...body, destinations: body.destinations.slice(1) };
      await refused('approve', partial, /reload it and decide again/);
      await refused('reject', { ...partial, reason: 'partial' }, /reload it and decide again/);
      expect(await read(uuid), 'a refused decision writes nothing').toEqual(reviewed);

      const result = await ok(`${B}/approve`, body);
      expect(result).toMatchObject({ destinations_processed: 2, name_decided: true });
      const after = await read(uuid);
      expect(after).toMatchObject({ status: 'approved', is_name_pending_approval: false, is_name_rejected: false });
      expect(statuses(after)).toEqual(['approved', 'approved']);
      await refused('approve', packageOf(after), /Nothing is awaiting approval/);
      await nextSecond();
      await refused('reject', { ...body, reason: 'late' }, /decide again/);
      expect(await read(uuid), 'a repeated decision writes nothing').toEqual(after);
    });

    await test.step('reject the whole package, then edit and approve again', async () => {
      const uuid = await create('reject', 1);
      await ok(`${B}/approve`, packageOf(await read(uuid)));
      await rename(uuid, 'reject-renamed');
      await editDestination((await read(uuid)).destinations[0].destination_uuid);
      await addDestination(uuid);
      const reviewed = await read(uuid);
      expect(reviewed.status).toBe('pending_changes');
      const result = await ok(`${B}/reject`, { ...packageOf(reviewed), reason: 'wrong account' });
      expect(result).toMatchObject({ destinations_processed: 2, name_decided: true });
      const rejected = await read(uuid);
      expect(rejected).toMatchObject({
        status: 'rejected', is_name_rejected: true, is_name_pending_approval: false, display_name: reviewed.display_name,
      });
      expect(statuses(rejected)).toEqual(['rejected', 'rejected']);

      await rename(uuid, 'reject-fixed');
      for (const d of rejected.destinations) await editDestination(d.destination_uuid);
      await ok(`${B}/approve`, packageOf(await read(uuid)));
      expect(await read(uuid)).toMatchObject({ status: 'approved', is_name_rejected: false });
    });

    await test.step('a change during the review refuses the decision', async () => {
      const changes = {
        name: (b) => rename(b.beneficiary_uuid, 'stale-name-2'),
        destination: (b) => editDestination(b.destinations[0].destination_uuid),
        added: (b) => addDestination(b.beneficiary_uuid),
      };
      for (const [label, change] of Object.entries(changes)) {
        const uuid = await create(`stale-${label}`, 1);
        const reviewed = await read(uuid);
        await nextSecond();
        await change(reviewed);
        const changed = await read(uuid);
        await refused('approve', packageOf(reviewed), /changed since you reviewed it/);
        await refused('reject', { ...packageOf(reviewed), reason: 'stale' }, /changed since you reviewed it/);
        expect(await read(uuid), `${label}: nothing decided`).toEqual(changed);
      }
    });

    await test.step('negative requests', async () => {
      const uuid = await create('negative', 1);
      const other = await create('negative-other', 1);
      const before = await read(uuid);
      const body = packageOf(before);
      await refused('approve', { ...body, beneficiary_uuid: NO_UUID }, /Beneficiary not found/);
      await refused('approve', { ...body, updated_at: undefined }, /.+/, 'updated_at');
      await refused('approve', { ...body, updated_at: 'yesterday' }, /.+/, 'updated_at');
      await refused('approve', { ...body, destinations: [body.destinations[0], body.destinations[0]] }, /more than once/);
      await refused('approve', {
        ...body, destinations: [...body.destinations, ...packageOf(await read(other)).destinations],
      }, /does not belong to this beneficiary/);
      for (const reason of ['', '     ', 'ab', 'я'.repeat(501)]) {
        await refused('reject', { ...body, reason }, /.+/, 'reason');
      }
      expect(await read(uuid), 'refused requests write nothing').toEqual(before);
      await ok(`${B}/archive`, { beneficiary_uuid: other });
      await refused('approve', packageOf(await read(other)), /Archived beneficiary/);
    });

    await test.step('documents do not move the status and go on record with the decision', async () => {
      const uuid = await create('documents', 1);
      await ok(`${B}/approve`, packageOf(await read(uuid)));
      const approved = await read(uuid);
      const upload = await api.post(`${B}/document-upload`, {
        multipart: {
          beneficiary_uuid: uuid,
          file: { name: 'qa-so3823.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% synthetic\n%%EOF') },
        },
      });
      expect(upload.status(), 'document upload (needs S3)').toBe(200);
      const documentUuid = (await upload.json()).result.document.document_uuid;
      expect(await read(uuid)).toMatchObject({ status: 'approved', updated_at: approved.updated_at });
      await rename(uuid, 'documents-renamed');
      await ok(`${B}/approve`, packageOf(await read(uuid)));
      const history = await getJson(`${B}/change-history?beneficiary_uuid=${uuid}`);
      expect(history.audit_log.map((entry) => entry.summary).join('\n')).toContain('1 document(s) on record');
      await ok(`${B}/document-delete`, { document_uuid: documentUuid });
      expect(await read(uuid)).toMatchObject({ status: 'approved', documents: [] });
    });
  } finally {
    for (const uuid of created) {
      const b = await read(uuid);
      if (b.is_archived) continue;
      for (const d of b.destinations || []) {
        await post(`${B}/destination/delete-destination`, { destination_uuid: d.destination_uuid, reason: 'SO-3823 cleanup' });
      }
      const { status, body } = await post(`${B}/archive`, { beneficiary_uuid: uuid });
      expect.soft(status, `archive ${uuid}: ${JSON.stringify(body.error || {})}`).toBe(200);
    }
  }
});
