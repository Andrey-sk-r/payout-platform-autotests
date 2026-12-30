// WAIT FOR MERGE: SO-5029 — a SimplePay credential takes only a numeric client_id.
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function client(playwright) {
  const api = new PayoutApiClient(await playwright.request.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
  if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
  else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
  return api;
}

async function ok(responsePromise, label) {
  const response = await responsePromise;
  const body = await response.json();
  expect(response.status(), `${label}: ${JSON.stringify(body.error || '')}`).toBe(200);
  return body.result;
}

test.skip(process.env.RUN_SO5029 !== 'true', 'WAIT_FOR_MERGE_TO_REGRESS_SO-5029: see README.md');

test('SO-5029: create and update refuse a non-numeric SimplePay client_id', async ({ playwright }) => {
  const api = await client(playwright);
  const name = `qa-SO-5029-${Date.now()}`;
  const base = { provider_code: 'simplepay', name, api_key: 'qa-dummy-not-a-key', is_active: false };
  const refused = async (response, label) => {
    const body = await response.json();
    expect.soft(response.status(), label).toBe(400);
    expect.soft(body.error, label).toMatchObject({ code: 'invalid_value', field: 'client_id' });
  };
  for (const clientId of ['G118755', 'a@b.test', '0', '-5', '+416966', '0416966', '4169.66', '99999999999999999999']) {
    await refused(await api.createProviderCredential({ ...base, client_id: clientId }), `create ${clientId}`);
  }
  await ok(api.createProviderCredential({ ...base, client_id: '100001' }), 'create numeric');
  const find = async () => (await ok(api.get('/v1/payout-platform/provider-credential/get-list'), 'list')).list.find((c) => c.name.startsWith(name));
  const { uuid } = await find();
  try {
    await refused(await api.updateProviderCredential({ uuid, name, client_id: 'G118755' }), 'update');
    await ok(api.updateProviderCredential({ uuid, name: `${name}-renamed`, client_id: '100002' }), 'update numeric');
    expect(await find()).toMatchObject({ client_id: '100002', name: `${name}-renamed` });
  } finally {
    await ok(api.deleteProviderCredential({ uuid }), 'cleanup');
  }
});
