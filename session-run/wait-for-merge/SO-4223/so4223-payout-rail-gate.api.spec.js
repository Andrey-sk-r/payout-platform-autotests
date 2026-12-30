// WAIT_FOR_MERGE_TO_REGRESS_SO-4223
// SO-4223: a payout rail switched off in the organisation config ([payout_config.service_config],
// test has service_access_enforced=true) is refused before money moves: settings/me drops it from
// available_rails, a draft line gets field=rail code=service_disabled, create-destination answers
// 400 operation_not_allowed/organisation_service_disabled, and Approve of a batch validated before
// the switch-off ends with approve_status=error even with force_approve. A neighbour rail still works.
//
// The test switches off only eft_withdraw of SOLmate by an override for ~1-2 minutes and always
// restores the file config. A key missing from a declared section counts as disabled, so the
// override declares every payout key.
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { resolveOtp } = require('../../src/config/otp');

const PAYOUT_KEYS = {
  eft_withdraw: 'EFT', eft_rtc_withdraw: 'RTC', payshap_id: 'PayShap', phone_withdraw: 'E-wallet',
  payout_solmate_card: 'SOLmate card', payout_employee_card: 'Employee card',
  sms_otp_batch_approval: 'SMS OTP batch approval',
};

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

// Same contract as solnova_autotests (src/fixtures/auth.fixture.js, organisationConfigRestore).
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

// Effective (runtime) payout service config, as Hermes reads it.
async function effectiveEftWithdraw(orgApi, organisationUuid) {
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
  const section = (await response.json()).result?.config?.payout_config?.service_config;
  return section?.eft_withdraw?.enabled ?? 'not declared';
}

function oneTimeLine(runId, rail, amount, account) {
  return {
    amount,
    reference: `SO4223 ${rail}`,
    internal_reference: `QA-SO4223-${runId}-${rail}`,
    beneficiary: {
      is_one_time: true,
      beneficiary: { display_name: `QA SO4223 ${rail}` },
      destination: { rail, bank_identifier: 'fnb', bank_account_number: account },
    },
  };
}

test.describe('SO-4223 payout rail gate by the organisation service config', () => {
  test.skip(process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
    'WAIT_FOR_MERGE_TO_REGRESS_SO-4223: overrides the SOLmate config for ~2 min (EFT payouts of SOLmate are refused meanwhile) and submits a R10 test batch. Set ALLOW_MUTATING_BATCH_TESTS=true.');

  let orgApi;
  let orgToken;
  let fileConfig;
  let fileEft;
  const orgUuid = () => env('SOLMATE_ORGANISATION_UUID');

  test.beforeEach(async ({ playwright }) => {
    orgApi = await playwright.request.newContext({ baseURL: env('ORG_API_BASE_URL') });
    const orgLogin = await okJson(await orgApi.post('/v1/auth/login', {
      data: { login: env('ORG_API_LOGIN'), password: env('ORG_API_PASSWORD') },
    }), 'Org API login');
    orgToken = orgLogin?.result?.access_token || orgLogin?.result?.token;
    expect(orgToken, 'Org API token').toBeTruthy();

    await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'before');
    const file = await okJson(await orgApi.post(`${INTEGRATION}get-file-config`, {
      data: { organisation_uuid: orgUuid() }, timeout: 15_000,
    }), 'get SOLmate file config');
    const raw = file.result.config;
    fileConfig = typeof raw === 'string' ? JSON.parse(raw) : raw;
    fileEft = await effectiveEftWithdraw(orgApi, orgUuid());
  });

  test.afterEach(async () => {
    if (!orgApi) return;
    await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'after');
    await expect.poll(() => effectiveEftWithdraw(orgApi, orgUuid()), { timeout: 15_000 }).toEqual(fileEft);
    await orgApi.dispose();
  });

  test('SO4223-001: EFT switched off is refused on every gate point, RTC still works', async ({ playwright }, testInfo) => {
    const payoutRequest = await playwright.request.newContext({ baseURL: env('PLATFORM_API_BASE_URL') });
    const payoutApi = new PayoutApiClient(payoutRequest);
    const runId = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);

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

    // Before the switch-off: a batch with one valid EFT line, submitted (validated with EFT on).
    const early = await okJson(await payoutApi.createBatch({
      name: `QA SO-4223 approve gate ${runId}`, client_batch_reference: `QA-SO4223-A-${runId}`,
    }), 'create batch A');
    const earlyBatch = early.result.batch.batch_uuid;
    testInfo.annotations.push({ type: 'batch_uuid', description: earlyBatch });
    await okJson(await payoutApi.addBatchDraftLine({
      batch_uuid: earlyBatch, ...oneTimeLine(runId, 'eft', '10.00', '62042230001'),
    }), 'add EFT line to batch A');
    await okJson(await payoutApi.submitBatch({ batch_uuid: earlyBatch, force_submit: true }), 'submit batch A');

    const beneficiary = await okJson(await payoutApi.createBeneficiary({
      display_name: `QA SO4223 dest ${runId}`, creator_comment: 'SO-4223 rail gate',
    }), 'create beneficiary');
    const beneficiaryUuid = findDeep(beneficiary.result, (node) => node.beneficiary_uuid)?.beneficiary_uuid;
    expect(beneficiaryUuid, 'beneficiary uuid').toBeTruthy();

    const config = structuredClone(fileConfig);
    config.organisation_uuid = orgUuid();
    config.payout_config = config.payout_config || {};
    config.payout_config.service_config = Object.fromEntries(Object.entries(PAYOUT_KEYS)
      .map(([key, title]) => [key, { title, enabled: key !== 'eft_withdraw' }]));

    try {
      await okJson(await orgApi.post(`${INTEGRATION}update-config`, {
        headers: { Authorization: `Bearer ${orgToken}` },
        data: { organisation_uuid: orgUuid(), organisation_config: JSON.stringify(config) },
      }), 'override: EFT off');
      await expect.poll(() => effectiveEftWithdraw(orgApi, orgUuid()), { timeout: 15_000 }).toBe(false);

      // settings/me: eft is gone, the rest stay in order.
      const me = await payoutApi.me();
      const rails = findDeep(me, (node) => Array.isArray(node.available_rails))?.available_rails;
      expect(rails).toEqual(['rtc', 'payshap', 'e-wallet', 'solmate_card', 'employee_card']);

      // Draft line: EFT invalid with the flat code, RTC valid.
      const draft = await okJson(await payoutApi.createBatch({
        name: `QA SO-4223 draft gate ${runId}`, client_batch_reference: `QA-SO4223-B-${runId}`,
      }), 'create batch B');
      const draftBatch = draft.result.batch.batch_uuid;
      testInfo.annotations.push({ type: 'batch_uuid', description: draftBatch });
      const eftLine = await okJson(await payoutApi.addBatchDraftLine({
        batch_uuid: draftBatch, ...oneTimeLine(runId, 'eft', '10.00', '62042230002'),
      }), 'add EFT draft line');
      expect(findDeep(eftLine, (node) => node.code === 'service_disabled'),
        'EFT draft line: field=rail code=service_disabled').toMatchObject({ field: 'rail', code: 'service_disabled' });
      const rtcLine = await okJson(await payoutApi.addBatchDraftLine({
        batch_uuid: draftBatch, ...oneTimeLine(runId, 'rtc', '10.00', '62042230003'),
      }), 'add RTC draft line');
      expect(findDeep(rtcLine, (node) => node.code === 'service_disabled'), 'RTC draft line is not refused').toBeNull();

      // create-destination on EFT: 400 operation_not_allowed / organisation_service_disabled.
      const destination = await payoutApi.createBeneficiaryDestination({
        beneficiary_uuid: beneficiaryUuid, rail: 'eft', bank_identifier: 'fnb', bank_account_number: '62042230004',
      });
      expect(destination.status(), 'create-destination EFT').toBe(400);
      const destinationError = (await destination.json()).meta?.error || {};
      expect(destinationError).toMatchObject({ code: 'operation_not_allowed', sub_code: 'organisation_service_disabled' });

      // Approve of batch A (EFT validated before): refused, and force_approve does not override it.
      await okJson(await payoutApi.requestBatchApprovalOtp({ batch_uuid: earlyBatch }), 'request approve OTP');
      const approved = await okJson(await payoutApi.approveBatch({
        batch_uuid: earlyBatch,
        email_otp: emailOtp(),
        phone_otp: env('PLATFORM_APPROVAL_PHONE_OTP'),
        force_approve: true,
      }), 'approve batch A');
      expect(approved.result.approve_status).toBe('error');
      expect(findDeep(approved.result, (node) => node.rail === 'eft'), 'approve: EFT line refused').toBeTruthy();
    } finally {
      await restoreOrganisationConfig(orgApi, orgToken, orgUuid(), 'after the override in');
      await payoutRequest.dispose();
    }
  });
});
