// WAIT FOR MERGE: SO-4841 — Pull from Xero (pdf mode) writes render_reason = no_attachments to a legacy
// xero_render record without a reason when the bill has no attachments, and changes nothing else; a repeat
// Pull changes nothing. Runs only on STAGE (preprod-lightweight) with a live Xero connection (README.md).
// Read-only towards money: Pull from Xero only, no new bills are imported.
const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO4841 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-4841: needs STAGE with a live Xero connection and the bills from README.md');

const XERO_CONNECTION_NAME = optionalEnv('SO4841_XERO_CONNECTION_NAME', 'Payout QA SO-4591');
// Bill without attachments in Xero (README.md); its inbox record is a Xero render.
const NO_ATTACHMENTS_INVOICE = optionalEnv('SO4841_NO_ATTACHMENTS_INVOICE', 'QA-SO4595-NOPDF-1211');
// Bill with an attachment in Xero; its record keeps the supplier's file and no render reason.
const WITH_ATTACHMENT_INVOICE = optionalEnv('SO4841_WITH_ATTACHMENT_INVOICE', 'QA4614-EDIT');
const POLL_MS = 5_000;
const POLL_TRIES = 24;
const SETTLE_MS = 45_000;

const stageOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// The fields a reason backfill must not touch, plus the reason itself.
const fingerprint = (r) => [r.render_reason || '', r.file_origin || '', r.parse_status, r.status,
  r.updated_at, r.version, r.file_size, r.filename].join('|');

test.describe('SO-4841 render_reason backfill on Pull from Xero', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  let api;
  let apiContext;
  let connection;

  async function listAll() {
    let all = [];
    for (let offset = 0; offset < 5000; offset += 200) {
      const page = (await (await api.get('/v1/payout-platform/invoice-inbox/list',
        { params: { limit: '200', offset: String(offset), include_archived: 'true' } })).json()).result.list;
      all = all.concat(page);
      if (page.length < 200) break;
    }
    return all;
  }

  async function pull() {
    const enqueue = await api.post('/v1/payout-platform/invoice-inbox/import-from-xero',
      { data: { provider_credential_uuid: connection.uuid } });
    expect(enqueue.ok(), 'import-from-xero').toBeTruthy();
    const actionUuid = (await enqueue.json()).result.action.provider_action_uuid;
    let action;
    for (let i = 0; i < POLL_TRIES; i += 1) {
      action = (await (await api.post('/v1/payout-platform/payroll-import/get-action-status',
        { data: { action_uuid: actionUuid } })).json()).result;
      if (['completed', 'failed'].includes(action.status)) break;
      await sleep(POLL_MS);
    }
    expect(action.status, `Xero import action ${actionUuid}`).toBe('completed');
    expect(action.summary.errors).toEqual([]);
    return action.summary;
  }

  const byInvoice = (list, number) => list.find((r) => r.source === 'xero'
    && (r.parsed_data?.invoice_number === number || r.dedup_invoice_number === number.toLowerCase()));

  test.beforeAll(async () => {
    apiContext = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(apiContext);
    await api.loginWithOtp({
      email: requiredEnv('PLATFORM_USER_EMAIL'),
      password: requiredEnv('PLATFORM_USER_PASSWORD'),
      otpCode: stageOtp(),
    });
    const credentials = await (await api.get('/v1/payout-platform/provider-credential/get-list',
      { params: { provider_code: 'xero' } })).json();
    connection = credentials.result.list.find((c) => c.name === XERO_CONNECTION_NAME && c.is_active);
    expect(connection, `active Xero connection "${XERO_CONNECTION_NAME}" (reconnect it if needs_reconnect)`)
      .toBeTruthy();
    expect(connection.needs_reconnect_for_attachments, 'attachments scope granted').toBe(false);
  });

  test.afterAll(async () => {
    await apiContext?.dispose();
  });

  test('TC1/TC2: after Pull the no-attachments render has its reason, the attachment record has none', async () => {
    const before = await listAll();
    const legacy = byInvoice(before, NO_ATTACHMENTS_INVOICE);
    expect(legacy, `inbox record of ${NO_ATTACHMENTS_INVOICE} (README.md)`).toBeTruthy();
    expect(legacy.file_origin).toBe('xero_render');

    await pull();
    await sleep(SETTLE_MS); // a re-fetch of an attachment (SO-4613) finishes after the action

    const after = await listAll();
    const rendered = after.find((r) => r.invoice_inbox_uuid === legacy.invoice_inbox_uuid);
    expect(rendered.render_reason, 'reason of a render whose bill has no attachments').toBe('no_attachments');
    expect(rendered.file_origin).toBe('xero_render');
    if (!legacy.render_reason) {
      // Prepared legacy record (README.md, SQL): only the reason may change.
      for (const field of ['parse_status', 'status', 'updated_at', 'version', 'file_size', 'filename']) {
        expect(rendered[field], `${field} unchanged by the backfill`).toEqual(legacy[field]);
      }
    }

    const attached = byInvoice(after, WITH_ATTACHMENT_INVOICE);
    expect(attached, `inbox record of ${WITH_ATTACHMENT_INVOICE} (README.md)`).toBeTruthy();
    expect(attached.file_origin, 'bill with an attachment keeps / gets the original').toBe('xero_attachment');
    expect(attached.render_reason ?? null, 'no render reason on an attachment record').toBeNull();
  });

  test('TC3: a repeat Pull changes no inbox record', async () => {
    const before = Object.fromEntries((await listAll()).map((r) => [r.invoice_inbox_uuid, fingerprint(r)]));
    const summary = await pull();
    expect(summary.imported, 'nothing new in Xero between the pulls').toBe(0);
    expect(summary.queued_files).toBe(0);
    await sleep(10_000);
    const changed = (await listAll())
      .filter((r) => before[r.invoice_inbox_uuid] !== undefined && before[r.invoice_inbox_uuid] !== fingerprint(r))
      .map((r) => r.invoice_inbox_uuid);
    expect(changed, 'records changed by a repeat Pull').toEqual([]);
  });
});
