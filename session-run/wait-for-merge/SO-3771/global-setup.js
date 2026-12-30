// One login per run: a failed test restarts the worker, and a second OTP is refused for 6 minutes.
// The tokens live only in the environment of this run.
const { request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const ALLOWED_HOSTS = ['api.olympus.test.solcard.co.za', process.env.EPIC_API_HOST];

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

module.exports = async () => {
  if (process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true') return;
  const baseURL = env('PLATFORM_API_BASE_URL');
  if (!ALLOWED_HOSTS.includes(new URL(baseURL).host)) throw new Error('SO-3771 runs on test stands only');
  // The regression orchestrator can supply an already authenticated, organisation-scoped token.
  if (process.env.PLATFORM_ACCESS_TOKEN) {
    process.env.SO3771_ACCESS_TOKEN = process.env.PLATFORM_ACCESS_TOKEN;
    return;
  }
  const request = await playwrightRequest.newContext({ baseURL });
  const api = new PayoutApiClient(request);
  await api.loginWithOtp({
    email: env('PLATFORM_USER_EMAIL'), password: env('PLATFORM_USER_PASSWORD'), otpCode: emailOtp(),
  });
  if (process.env.SOLMATE_ORGANISATION_UUID) {
    const response = await api.post('/v1/payout-platform/auth/switch-organisation', {
      data: { organisation_uuid: process.env.SOLMATE_ORGANISATION_UUID },
    });
    if (!response.ok()) throw new Error(`switch-organisation: HTTP ${response.status()}`);
    api.accessToken = (await response.json()).result.access_token;
  }
  process.env.SO3771_ACCESS_TOKEN = api.accessToken;
  await request.dispose();
};
