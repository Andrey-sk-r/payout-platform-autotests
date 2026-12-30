// WAIT_FOR_MERGE_TO_REGRESS_SO-5125
// SO-5125: PaySpace credential (provider_code payspace, client_id + client_secret) behind the
// organisation flag payout_config.features_config.pay_space. What can be checked without a PaySpace
// mock or staging key (test has neither):
//  - flag off: create payspace and company-list -> 400 operation_not_allowed/organisation_service_disabled;
//  - flag on: create with an invented pair -> provider_credential.rejected (also on repeats and in
//    parallel), the secret is never echoed; create validation (provider_code, empty secret, api_key does
//    not replace the secret, max lengths); company-list with broken uuids -> not_found/invalid_value,
//    never 5xx; company-list on an own SimplePay key -> "must belong to PaySpace";
//  - isolation: get-by-uuid / update / delete of an unknown uuid -> not_found (optionally a foreign one
//    from SO5125_FOREIGN_CREDENTIAL_UUID, read-only get-by-uuid and company-list only).
// The flag is switched on by a short override of the organisation config and always restored.
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const INTEGRATION = '/v1/integration-test/organisation/';
const PC = '/v1/payout-platform/provider-credential/';
const COMPANY_LIST = '/v1/payout-platform/payspace/company-list';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Organisation: SOLmate by default; SO5125_ORGANISATION_UUID lets a run use another test org.
const orgUuid = () => process.env.SO5125_ORGANISATION_UUID || env('SOLMATE_ORGANISATION_UUID');

async function restoreOrganisationConfig(orgApi, stage) {
  let lastError;
  for (const delay of [0, 1000, 3000]) {
    if (delay) await sleep(delay);
    try {
      const response = await orgApi.post(`${INTEGRATION}restore-config`, {
        data: { organisation_uuid: orgUuid() }, timeout: 15_000,
      });
      expect(response.status(), `restore-config ${stage}: ${await response.text()}`).toBe(200);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function effectivePaySpace(orgApi) {
  const traceId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const signature = crypto.createHmac('sha256', env('HERMES_SERVICE_SECRET'))
    .update(`${traceId}\n${timestamp}`).digest('hex');
  const response = await orgApi.post('/v1/hermes-service/organisation/get-config', {
    headers: { 'Api-User': 'hermes_service', 'Api-Key': signature, 'X-Trace-Id': traceId, 'X-Timestamp': timestamp },
    data: { organisation_uuid: orgUuid() }, timeout: 15_000,
  });
  expect(response.status(), 'hermes-service get-config').toBe(200);
  return (await response.json()).result?.config?.payout_config?.features_config?.pay_space?.enabled ?? false;
}

async function error(response) {
  const text = await response.text();
  expect(response.status(), text).toBe(400);
  return { body: JSON.parse(text).error, text };
}

test.describe('SO-5125 PaySpace credential behind the pay_space flag', () => {
  test.skip(process.env.RUN_SO5125_PAYSPACE_GATE !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-5125: overrides the organisation config (pay_space on) for ~1 min. Set RUN_SO5125_PAYSPACE_GATE=true.');

  let orgApi;
  let api;
  let fileConfig;
  const secret = `qaFakeSecret-${crypto.randomUUID()}`;
  const clientId = `qa-so5125-fake-${crypto.randomUUID().slice(0, 8)}`;
  const payspace = (over = {}) => ({ provider_code: 'payspace', name: 'QA SO5125 autotest', client_id: clientId, client_secret: secret, is_active: false, ...over });

  test.beforeEach(async ({ playwright }) => {
    orgApi = await playwright.request.newContext({ baseURL: env('ORG_API_BASE_URL') });
    await restoreOrganisationConfig(orgApi, 'before');
    const file = await (await orgApi.post(`${INTEGRATION}get-file-config`, { data: { organisation_uuid: orgUuid() } })).json();
    fileConfig = typeof file.result.config === 'string' ? JSON.parse(file.result.config) : file.result.config;
    expect(await effectivePaySpace(orgApi), 'pay_space is off by default').toBe(false);

    const request = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(request);
    await api.loginWithOtp({
      email: process.env.SO5125_USER_EMAIL || env('PLATFORM_USER_EMAIL'),
      password: process.env.SO5125_USER_PASSWORD || env('PLATFORM_USER_PASSWORD'),
      otpCode: emailOtp(),
    });
    const switched = await api.post('/v1/payout-platform/auth/switch-organisation', { data: { organisation_uuid: orgUuid() } });
    if (switched.ok()) {
      const body = await switched.json();
      api.accessToken = body.result.access_token;
      api.refreshToken = body.result.refresh_token;
    }
  });

  test.afterEach(async () => {
    if (!orgApi) return;
    await restoreOrganisationConfig(orgApi, 'after');
    await expect.poll(() => effectivePaySpace(orgApi), { timeout: 15_000 }).toBe(false);
    await orgApi.dispose();
  });

  test('SO5125-001: flag off refuses, flag on validates and rejects an invented pair, isolation holds', async () => {
    const randomUuid = crypto.randomUUID();
    const disabled = (e) => {
      expect(e.body.code).toBe('operation_not_allowed');
      expect(e.body.sub_code).toBe('organisation_service_disabled');
      expect(e.text).not.toContain(secret);
    };

    // Flag off.
    disabled(await error(await api.createProviderCredential(payspace())));
    disabled(await error(await api.get(COMPANY_LIST, { params: { provider_credential_uuid: randomUuid } })));
    for (const call of [
      api.getProviderCredentialByUuid(randomUuid),
      api.updateProviderCredential({ uuid: randomUuid, name: 'QA SO5125', client_id: '1' }),
      api.deleteProviderCredential({ uuid: randomUuid }),
    ]) expect((await error(await call)).body.code).toBe('not_found');
    const foreign = process.env.SO5125_FOREIGN_CREDENTIAL_UUID;
    if (foreign) expect((await error(await api.getProviderCredentialByUuid(foreign))).body.code).toBe('not_found');

    // Flag on (override, restored in afterEach).
    const config = structuredClone(fileConfig);
    config.organisation_uuid = orgUuid();
    config.payout_config.features_config.pay_space = { name: 'PaySpace', enabled: true };
    const override = await orgApi.post(`${INTEGRATION}update-config`, {
      data: { organisation_uuid: orgUuid(), organisation_config: JSON.stringify(config) },
    });
    expect(override.status(), await override.text()).toBe(200);
    await expect.poll(async () => {
      const me = await api.me();
      return (me.result?.user?.enabled_features || []).some((f) => f.code === 'pay_space');
    }, { timeout: 15_000 }).toBe(true);

    let ownSimplepay;
    try {
      // Invented pair: rejected every time, sequentially and in parallel, nothing saved.
      const attempts = [];
      for (let i = 0; i < 3; i += 1) attempts.push(await api.createProviderCredential(payspace()));
      attempts.push(...await Promise.all([0, 1, 2].map(() => api.createProviderCredential(payspace()))));
      for (const response of attempts) {
        const e = await error(response);
        expect(e.body.code).toBe('provider_credential');
        expect(e.body.sub_code).toBe('rejected');
        expect(e.text).not.toContain(secret);
      }
      // api_key does not replace the secret or bypass the token check.
      const noSecret = await error(await api.createProviderCredential(payspace({ client_secret: undefined, api_key: secret })));
      expect([noSecret.body.code, noSecret.body.field]).toEqual(['should_not_be_empty', 'client_secret']);
      expect((await error(await api.createProviderCredential(payspace({ api_key: 'qa-fake-api-key' })))).body.sub_code).toBe('rejected');
      expect((await error(await api.createProviderCredential(payspace({ client_secret: '   ' })))).body.field).toBe('client_secret');
      for (const code of ['PaySpace', ' payspace ', 'xero', 'unknown']) {
        const e = await error(await api.createProviderCredential(payspace({ provider_code: code })));
        expect([e.body.code, e.body.field]).toEqual(['invalid_value', 'provider_code']);
      }
      for (const [field, value] of [['name', 'n'.repeat(256)], ['client_id', 'c'.repeat(256)], ['client_secret', 's'.repeat(256)]]) {
        const e = await error(await api.createProviderCredential(payspace({ [field]: value })));
        expect([e.body.code, e.body.field]).toEqual(['invalid_value', field]);
      }

      // company-list: broken ids never reach the database as a 5xx.
      for (const id of ['not-a-uuid', "' OR 1=1 --", 'a'.repeat(300), randomUuid.toUpperCase(), randomUuid]) {
        const e = await error(await api.get(COMPANY_LIST, { params: { provider_credential_uuid: id } }));
        expect(e.body.code).toBe('not_found');
        expect(e.text).not.toMatch(/SQLSTATE|panic|goroutine/i);
      }
      expect((await error(await api.get(COMPANY_LIST, { params: { provider_credential_uuid: '' } }))).body.field).toBe('provider_credential_uuid');
      if (foreign) expect((await error(await api.get(COMPANY_LIST, { params: { provider_credential_uuid: foreign } }))).body.code).toBe('not_found');

      // An own non-PaySpace key is refused by company-list (SimplePay create does not call the provider).
      const created = await api.createProviderCredential({ provider_code: 'simplepay', name: 'QA SO5125 autotest', client_id: '5125012', api_key: 'qa-fake-simplepay-key', is_active: false });
      expect(created.status(), await created.text()).toBe(200);
      ownSimplepay = (await created.json()).result.credential.uuid;
      const notPaySpace = await error(await api.get(COMPANY_LIST, { params: { provider_credential_uuid: ownSimplepay } }));
      expect([notPaySpace.body.code, notPaySpace.body.field]).toEqual(['invalid_value', 'provider_credential_uuid']);
      expect(notPaySpace.text).toContain('must belong to PaySpace');

      const list = await api.listProviderCredentials({ provider_code: 'payspace' });
      expect(JSON.stringify(list)).not.toContain(clientId);
    } finally {
      if (ownSimplepay) await api.deleteProviderCredential({ uuid: ownSimplepay });
    }
  });
});
