// WAIT FOR MERGE: SO-3780 — approve codes survive a refusal that came before the code check, and a wrong code
// reopens Resend at once. batch/approve and batch/otp/request are always answered in the browser: nothing is
// approved, no code is sent. See README.md.
const { test, expect, chromium, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO3780 !== 'true' || process.env.ALLOW_MUTATING_BATCH_TESTS !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-3780: codes on a refused approve are only in the SO-2705 epic branch (README.md)');

const PP = '/v1/payout-platform/';
const SMS = '111111';
const EMAIL = '11111111';

const loginOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

test.describe('SO-3780 approve refusal keeps the codes', () => {
  test.describe.configure({ mode: 'serial' });
  let api; let browser; let page; let batch; let approveAnswer; let otpAnswer; let calls;

  const dialog = () => page.getByRole('dialog').filter({ hasText: 'Approve batch' });
  const sms = () => dialog().locator('input').nth(0);
  const email = () => dialog().locator('input').nth(1);
  const resend = () => dialog().getByRole('button', { name: 'Resend', exact: true });
  const approve = () => dialog().getByRole('button', { name: 'Approve', exact: true });
  const refuse = (code, detail) => ({ status: 400, json: { error: { title: code, detail, code, sub_code: '', trace_id: 'qa', field: '' } } });

  test.beforeAll(async () => {
    const newApi = async () => {
      const client = new PayoutApiClient(await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
      // Only accept a complete, explicitly supplied organisation-scoped test session from the runner.
      // Otherwise use a dedicated test login; the headless browser never uses the personal Chrome profile.
      if (process.env.PLATFORM_ACCESS_TOKEN && process.env.PLATFORM_REFRESH_TOKEN) {
        client.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
        client.refreshToken = process.env.PLATFORM_REFRESH_TOKEN;
        return client;
      }
      await client.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: loginOtp() });
      if (process.env.SOLMATE_ORGANISATION_UUID) {
        const switched = await client.post('/v1/payout-platform/auth/switch-organisation', { data: { organisation_uuid: process.env.SOLMATE_ORGANISATION_UUID } });
        expect(switched.ok(), 'switch organisation').toBe(true);
        const { result } = await switched.json();
        client.accessToken = result.access_token;
        client.refreshToken = result.refresh_token;
      }
      return client;
    };
    api = await newApi();
    const stamp = String(Date.now());
    const post = async (path, data) => {
      const response = await api.post(PP + path, { data });
      expect(response.ok(), `${path}: ${response.status()}`).toBeTruthy();
      return (await response.json()).result;
    };
    const day = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    batch = (await post('batch/create', { name: `qa-SO-3780-${stamp}`, client_batch_reference: `qa-SO-3780-${stamp}`, scheduled_at_sast: `${day} 10:00:00` })).batch;
    await post('batch/draft-line/add', { batch_uuid: batch.batch_uuid, amount: '10.00', reference: 'SO3780',
      beneficiary: { is_one_time: true, beneficiary: { display_name: `qa-SO-3780-${stamp}` },
        destination: { rail: 'eft', bank_identifier: 'fnb', bank_branch_code: '250655', bank_account_number: `62${stamp.slice(-8)}` } } });
    await post('batch/status/submit', { batch_uuid: batch.batch_uuid, force_submit: true });

    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // The page takes over the refresh token of this login; the API client keeps its access token for the cleanup.
    await context.addInitScript((token) => {
      if (!localStorage.getItem('pp.tokens')) localStorage.setItem('pp.tokens', JSON.stringify({ refreshToken: token }));
    }, api.refreshToken);
    page = await context.newPage();
    const answer = (name, pick) => async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      calls.push(name);
      const { status, json } = pick();
      return route.fulfill({ status, json, headers: { 'access-control-allow-origin': new URL(page.url()).origin, 'access-control-allow-credentials': 'true' } });
    };
    await context.route('**/v1/payout-platform/batch/approve', answer('approve', () => approveAnswer));
    await context.route('**/v1/payout-platform/batch/otp/request', answer('otp', () => otpAnswer));
  });

  test.beforeEach(async () => {
    calls = [];
    otpAnswer = { status: 200, json: { meta: {}, result: { status: 'OTP_SENT', delivery: { phone: 'qa', email: 'qa', expiresInSeconds: 360 } } } };
    await page.goto(`${requiredEnv('PLATFORM_BASE_URL')}/approvals/${batch.batch_uuid}/review`);
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click({ timeout: 30_000 });
    await dialog().getByRole('button', { name: 'Get codes via SMS and email' }).click();
    await expect(dialog()).toContainText(/expires in 5:\d\d/);
    await expect(resend()).toBeDisabled();
    await sms().fill(SMS);
    await email().fill(EMAIL);
  });

  test.afterAll(async () => {
    await browser?.close();
    if (!batch) return;
    const uuid = { batch_uuid: batch.batch_uuid, reason: 'SO-3780 autotest cleanup' };
    const now = (await (await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batch.batch_uuid } })).json()).result.batch;
    await api.post(`${PP}batch/status/return-for-edit`, { data: uuid });
    const removed = await api.post(`${PP}batch/status/mark-deleted`, { data: uuid });
    expect(now.status, 'the batch was never approved').toBe('submitted');
    expect(removed.ok(), 'cleanup').toBeTruthy();
  });

  const expectCodesKept = async () => {
    await expect(sms()).toHaveValue(SMS);
    await expect(email()).toHaveValue(EMAIL);
    await expect(dialog()).not.toContainText(/request (a )?new code/i);
    await expect(dialog()).toContainText(/expires in \d:\d\d/);
    await expect(resend()).toBeDisabled();
    await expect(approve()).toBeEnabled();
    await approve().click();
    await expect.poll(() => calls).toEqual(['otp', 'approve', 'approve']);
  };

  test('TC2: a line error keeps the codes and the countdown', async () => {
    approveAnswer = { status: 200, json: { meta: {}, result: { approve_status: 'error', batch, warnings: [], otp_consumed: false,
      validation_errors: [{ line_uuid: batch.batch_uuid, error_message: 'QA line refusal', beneficiary_name: 'qa', rail: 'eft', bypassable: false }] } } };
    await approve().click();
    await expect(dialog()).toContainText('QA line refusal');
    await expectCodesKept();
  });

  test('TC3: not enough money keeps the codes and the countdown', async () => {
    approveAnswer = refuse('not_enough_money', 'Insufficient balance. QA refusal');
    await approve().click();
    await expect(dialog()).toContainText('Insufficient balance');
    await expectCodesKept();
  });

  test('TC4: a wrong code opens Resend at once, a live code brings the countdown back', async () => {
    approveAnswer = refuse('otp_invalid', 'Invalid phone OTP code.');
    await approve().click();
    await expect(dialog()).toContainText('Invalid phone OTP code');
    await expect(resend()).toBeEnabled();
    otpAnswer = refuse('wait_timeout', 'Wait time 3m32s.');
    await resend().click();
    await expect(dialog()).toContainText(/expires in 3:\d\d/);
    await expect(resend()).toBeDisabled();
    expect(calls).toEqual(['otp', 'approve', 'otp']);
  });
});
