// WAIT_FOR_MERGE_TO_REGRESS_SO-3164
// SO-3164 / SO-4512: an ordered EFT line of a Payout batch is executed over Nedbank RTC when
// its amount is within the organisation threshold [eft.auto_rtc].max_amount (inclusive),
// and over the file EFT rail above it. Payout API shows only the line status, so the executed
// rail is read from Org API (EftWithdrawView.executed_is_rtc).
//
// The threshold of SOLmate on test is 5 000 000. The test lowers it to 50 000 (the default value
// from the ticket) by an override of the SOLmate config for about 1-2 minutes, only around the
// approve, and always restores the file config in `finally`.
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const THRESHOLD = '50000';
const AT_LIMIT = '50000.00';
const ABOVE_LIMIT = '50000.01';

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const emailOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

async function okJson(response, label) {
  await expect(response, label).toBeOK();
  return response.json();
}

function findDeep(value, predicate) {
  if (!value || typeof value !== 'object') return null;
  if (predicate(value)) return value;
  for (const child of Object.values(value)) {
    const found = findDeep(child, predicate);
    if (found) return found;
  }
  return null;
}

const INTEGRATION = '/v1/integration-test/organisation/';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Same contract as solnova_autotests (src/fixtures/auth.fixture.js, organisationConfigRestore):
// restore-config with the Org API token, three attempts, HTTP 200 required.
async function restoreOrganisationConfig(orgApi, orgToken, organisationUuid, stage) {
  let lastError;
  for (const delay of [0, 1000, 3000]) {
    if (delay) await sleep(delay);
    try {
      const response = await orgApi.post(`${INTEGRATION}restore-config`, {
        headers: { Authorization: `Bearer ${orgToken}` },
        data: { organisation_uuid: organisationUuid },
        timeout: 15_000,
      });
      const text = await response.text();
      expect(response.status(), `Failed to restore organisation config ${stage} the test: ${text}`).toBe(200);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

// Effective (runtime) config, as solnova_autotests HermesServiceApi.getOrganisationConfig reads it.
async function effectiveAutoRtc(orgApi, organisationUuid) {
  const traceId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const signature = crypto.createHmac('sha256', env('HERMES_SERVICE_SECRET'))
    .update(`${traceId}\n${timestamp}`).digest('hex');
  const response = await orgApi.post('/v1/hermes-service/organisation/get-config', {
    headers: { 'Api-User': 'hermes_service', 'Api-Key': signature, 'X-Trace-Id': traceId, 'X-Timestamp': timestamp },
    data: { organisation_uuid: organisationUuid },
    timeout: 15_000,
  });
  expect(response.status(), 'hermes-service get-config').toBe(200);
  const autoRtc = (await response.json()).result?.config?.eft?.auto_rtc;
  return { enabled: autoRtc?.enabled, max_amount: autoRtc?.max_amount };
}

function linesOf(body) {
  const batch = body?.result?.batch;
  return batch?.line_items || batch?.draft_line_items || [];
}

test.describe('SO-3164 EFT line routing by the organisation auto-RTC threshold', () => {
  test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-3164: creates and approves a real test batch (R100 000.01 + fees) and overrides the SOLmate config for ~2 min. Set ALLOW_MUTATING_BATCH_TESTS=true.');

  let orgApi;
  let orgToken;
  let fileAutoRtc;
  let fileConfig;
  const orgUuid = () => env('SOLMATE_ORGANISATION_UUID');

  test.beforeEach(async ({ playwright }) => {
    orgApi = await playwright.request.newContext({ baseURL: env('ORG_API_BASE_URL') });
    // Org API session of SOLmate: restores the config and reads the executed rail of each payout.
    const orgLogin = await okJson(await orgApi.post('/v1/auth/login', {
      data: { login: env('ORG_API_LOGIN'), password: env('ORG_API_PASSWORD') },
    }), 'Org API login');
    orgToken = orgLogin?.result?.access_token || orgLogin?.result?.token;
    expect(orgToken, 'Org API token').toBeTruthy();

    // Start from the default (file) config, like the organisationConfigRestore fixture.
    await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'before');
    const file = await okJson(await orgApi.post(`${INTEGRATION}get-file-config`, {
      data: { organisation_uuid: orgUuid() }, timeout: 15_000,
    }), 'get SOLmate file config');
    const raw = file.result.config;
    fileConfig = typeof raw === 'string' ? JSON.parse(raw) : raw;
    fileAutoRtc = { enabled: fileConfig.eft.auto_rtc.enabled, max_amount: fileConfig.eft.auto_rtc.max_amount };
  });

  test.afterEach(async () => {
    if (!orgApi) return;
    // Always back to the default config, even if the test failed in the middle.
    await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'after');
    await expect.poll(() => effectiveAutoRtc(orgApi, orgUuid()), { timeout: 15_000 }).toEqual(fileAutoRtc);
    await orgApi.dispose();
  });

  test('SO3164-001: EFT line R50 000.00 goes over RTC, R50 000.01 stays on file EFT', async ({ playwright }, testInfo) => {
    const payoutRequest = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    const payoutApi = new PayoutApiClient(payoutRequest);
    const runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const orgHeaders = { Authorization: `Bearer ${orgToken}` };

    // Payout API: log in and work in SOLmate.
    await payoutApi.loginWithOtp({
      email: env('PLATFORM_USER_EMAIL'),
      password: env('PLATFORM_USER_PASSWORD'),
      otpCode: emailOtp(),
    });
    const switched = await okJson(await payoutApi.post('/v1/payout-platform/auth/switch-organisation', {
      data: { organisation_uuid: orgUuid() },
    }), 'switch organisation');
    payoutApi.accessToken = switched.result.access_token;
    payoutApi.refreshToken = switched.result.refresh_token;

    // Draft batch with two one-time EFT lines on both sides of the threshold.
    const created = await okJson(await payoutApi.createBatch({
      name: `QA SO-3164 auto-RTC threshold ${runId}`,
      client_batch_reference: `QA-SO3164-${runId}`,
    }), 'create batch');
    const batchUuid = created.result.batch.batch_uuid;
    testInfo.annotations.push({ type: 'batch_uuid', description: batchUuid });

    for (const [amount, account] of [[AT_LIMIT, '62012345678'], [ABOVE_LIMIT, '62012345679']]) {
      // display_name allows + - _ # (no dot), reference allows / - ? : ( ) . , ' + (no underscore):
      // a hyphen fits both.
      const label = amount.replace('.', '-');
      await okJson(await payoutApi.addBatchDraftLine({
        batch_uuid: batchUuid,
        amount,
        reference: `SO3164 EFT ${label}`,
        internal_reference: `QA-SO3164-${runId}-${label}`,
        beneficiary: {
          is_one_time: true,
          beneficiary: { display_name: `QA SO3164 ${label}` },
          destination: { rail: 'eft', bank_identifier: 'fnb', bank_account_number: account },
        },
      }), `add EFT line ${amount}`);
    }
    await okJson(await payoutApi.submitBatch({ batch_uuid: batchUuid, force_submit: true }), 'submit batch');

    // Override only the threshold, only while the withdrawals are created.
    const config = structuredClone(fileConfig);
    config.organisation_uuid = orgUuid();
    config.eft.auto_rtc.max_amount = THRESHOLD;

    let lines = [];
    try {
      await okJson(await orgApi.post(`${INTEGRATION}update-config`, {
        headers: { Authorization: `Bearer ${orgToken}` },
        data: { organisation_uuid: orgUuid(), organisation_config: JSON.stringify(config) },
      }), 'override SOLmate threshold');
      await expect.poll(() => effectiveAutoRtc(orgApi, orgUuid()), { timeout: 15_000 })
        .toEqual({ enabled: fileAutoRtc.enabled, max_amount: THRESHOLD });

      await okJson(await payoutApi.requestBatchApprovalOtp({ batch_uuid: batchUuid }), 'request approve OTP');
      const approved = await okJson(await payoutApi.approveBatch({
        batch_uuid: batchUuid,
        email_otp: emailOtp(),
        phone_otp: env('PLATFORM_APPROVAL_PHONE_OTP'),
        force_approve: true,
      }), 'approve batch');
      expect(approved.result.approve_status).toBe('success');

      // The rail is chosen when the withdrawal is created: wait for both operation UUIDs.
      await expect.poll(async () => {
        lines = linesOf(await payoutApi.getBatchByUuid(batchUuid));
        return lines.filter((line) => line.operation_uuid).length;
      }, { timeout: 4 * 60_000, intervals: [10_000] }).toBe(2);
    } finally {
      // Keep the override window short: restore as soon as the rail is chosen (afterEach repeats it).
      await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'inside');
    }
    await expect.poll(() => effectiveAutoRtc(orgApi, orgUuid()), { timeout: 15_000 }).toEqual(fileAutoRtc);

    // Both lines reach Success in Payout.
    await expect.poll(async () => {
      lines = linesOf(await payoutApi.getBatchByUuid(batchUuid));
      return lines.map((line) => `${line.amount}:${line.status}`).sort();
    }, { timeout: 10 * 60_000, intervals: [20_000] }).toEqual(['50000.01:success', '50000:success']);

    // Org API: ordered rail is EFT for both, executed rail differs by the threshold.
    const expected = { '50000': true, '50000.01': false };
    for (const line of lines) {
      expect(line.operation_type, `operation type of ${line.amount}`).toBe('eft_withdraw');
      const view = await okJson(await orgApi.get('/v1/organisation/service-operation/get-full-data-by-uuid', {
        headers: orgHeaders,
        params: { operation_uuid: line.operation_uuid, service_operation_type: 'eft_withdraw' },
      }), `Org API operation of ${line.amount}`);
      const withdraw = findDeep(view.result, (o) => Object.hasOwn(o, 'executed_is_rtc'));
      expect(withdraw, `EftWithdrawView of ${line.amount}`).toBeTruthy();
      expect(withdraw.external_uniq_id, 'withdrawal is the payout line').toBe(line.line_uuid);
      expect(withdraw.is_rtc, `ordered rail of ${line.amount}`).toBe(false);
      expect(withdraw.executed_is_rtc, `executed rail of ${line.amount}`).toBe(expected[String(Number(line.amount))]);
      expect(withdraw.status, `withdrawal status of ${line.amount}`).toBe('done_success');
    }

    await payoutRequest.dispose();
  });
});
