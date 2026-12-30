const { test, expect } = require('@playwright/test');
const { invoiceFixture, uniqueUpload } = require('../fixtures/invoice-test-assets');


test.setTimeout(420_000);
// Each invoice scenario creates an isolated fixture. With one worker they run sequentially,
// but a real failure must not suppress the remaining invoice results.

function parseWaitTimeoutMs(text) {
  const match = text.match(/Wait time\s*(?:(\d+)m)?(?:(\d+)s)?/i);
  return match ? (Number(match[1] || 0) * 60 + Number(match[2] || 0) + 5) * 1000 : 0;
}

async function requestOtpToken(api) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await api.post(`${process.env.PLATFORM_API_BASE_URL}/v1/payout-platform/auth/request-otp-email`, {
      data: { email: process.env.PLATFORM_USER_EMAIL, password: process.env.PLATFORM_USER_PASSWORD },
      timeout: 30_000,
    });
    const text = await response.text();
    if (response.ok()) return JSON.parse(text).result.temp_token;
    const waitMs = parseWaitTimeoutMs(text);
    if (waitMs && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    throw new Error(`request OTP email failed: ${response.status()} ${text}`);
  }
}


let invoiceContext;
let activeTokenPair;

// The app rotates refresh tokens. Isolate each invoice scenario instead of
// sharing the same token/storage file across failing/restarted Playwright workers.
async function freshInvoicePage(browser, request) {
  const tempToken = await requestOtpToken(request);
  const loginResponse = await request.post(process.env.PLATFORM_API_BASE_URL + '/v1/payout-platform/auth/login', {
    data: { email: process.env.PLATFORM_USER_EMAIL, temp_token: tempToken, otp_code: process.env.PLATFORM_EMAIL_OTP },
  });
  await expect(loginResponse, 'invoice session login').toBeOK();
  activeTokenPair = (await loginResponse.json()).result;
  invoiceContext = await browser.newContext({ baseURL: process.env.PLATFORM_BASE_URL, viewport: { width: 1440, height: 900 } });
  const page = await invoiceContext.newPage();
  page.setDefaultTimeout(20_000);
  // Follow the same bootstrap used by session-auth.setup.js; account tokens
  // are scoped to this isolated context and refreshed by the application.
  await page.goto('/login');
  await page.evaluate(refreshToken => {
    localStorage.setItem('pp.tokens', JSON.stringify({ refreshToken }));
  }, activeTokenPair.refresh_token);
  const refresh = page.waitForResponse(r => r.url().endsWith('/auth/refresh-token') && r.request().method() === 'POST', { timeout: 30_000 });
  await page.goto('/dashboard');
  const response = await refresh;
  expect(response.ok(), 'frontend session refresh').toBeTruthy();
  activeTokenPair = (await response.json()).result;
  await expect(page).toHaveURL(/dashboard/);
  page.on('response', async response => {
    if (response.ok() && response.url().endsWith('/auth/refresh-token')) {
      const current = (await response.json().catch(() => ({}))).result;
      if (current?.access_token) activeTokenPair = current;
    }
  });
  return page;
}

async function login(page) {
  // A fresh, isolated authenticated page is already navigated to Dashboard.
  // Never send the fixed Stage OTP again just because a previous test changed route.
  await expect(page).not.toHaveURL(/\/login|\/otp/);
}

test.afterEach(async () => {
  await invoiceContext?.close();
  invoiceContext = undefined;
  activeTokenPair = undefined;
});

async function waitForTerminalParse(row) {
  await expect(row.getByText(/^parsing(?:[.…:]*)$|^Processing$|^Pending$/i)).toHaveCount(0, { timeout: 90_000 });
}

function escaped(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function uploadInvoice(page, fixturePath, prefix, testInfo, { waitForTerminal = true } = {}) {
  const upload = uniqueUpload(fixturePath, prefix, testInfo);
  await page.goto('/invoice-inbox?page=1&limit=25');
  await page.getByRole('button', { name: 'Upload invoice' }).first().click();
  await page.locator('input[type="file"]').setInputFiles(upload);
  await page.getByRole('button', { name: 'Upload', exact: true }).click();

  const row = page.getByRole('row', { name: new RegExp(escaped(upload.name)) });
  await expect(row).toBeVisible({ timeout: 45_000 });
  if (waitForTerminal) await waitForTerminalParse(row);
  return { row, fileName: upload.name };
}

async function selectInvoice(row) {
  const selection = row.getByRole('checkbox');
  await expect(selection).toBeEnabled();
  await selection.check({ force: true });
}

async function createDraftFromSelection(page, expectedFileNames) {
  await page.getByRole('button', { name: new RegExp(`Create batch \\(${expectedFileNames.length}\\)`) }).click();
  const dialog = page.getByRole('dialog', { name: 'Create batch from invoices' });
  await expect(dialog).toBeVisible();
  for (const fileName of expectedFileNames) {
    await expect(dialog.getByText(fileName, { exact: true })).toBeVisible();
  }
  await dialog.getByRole('button', { name: /^Create batch$/i }).click();
  await page.waitForURL(/\/payouts\/[^/]+\/draft/, { timeout: 45_000 });
  return page.url().match(/\/payouts\/([^/]+)\/draft/)?.[1] || null;
}

async function createDraftFromFixture(page, fixturePath, prefix, testInfo) {
  const uploaded = await uploadInvoice(page, fixturePath, prefix, testInfo);
  await expect(uploaded.row.getByText(/^new$/i)).toBeVisible();
  await selectInvoice(uploaded.row);
  const batchUuid = await createDraftFromSelection(page, [uploaded.fileName]);
  expect(batchUuid, 'created draft batch uuid').toBeTruthy();
  await expect(invoiceRow(page, uploaded.fileName)).toBeVisible({ timeout: 45_000 });
  return { ...uploaded, batchUuid };
}

// SO-3963/SO-4087: the filename is the accessible name of the receipt icon.
function invoiceRow(page, fileName) {
  return page.getByRole('row').filter({ has: page.getByLabel(new RegExp(escaped(fileName))) });
}
async function openLineDetails(page, fileName) {
  const row = invoiceRow(page, fileName);
  await expect(row).toHaveCount(1, { timeout: 45_000 });
  await row.click();
  const drawer = page.getByRole('dialog', { name: /Line details|Batch line details/i });
  await expect(drawer).toBeVisible();
  return drawer;
}
async function openOnlyLineEditor(page, fileName) {
  const drawer = await openLineDetails(page, fileName);
  await drawer.getByRole('button', { name: 'Edit line', exact: true }).click();
  const editor = page.getByRole('dialog').last();
  await expect(editor.getByRole('button', { name: 'Save changes' })).toBeVisible();
  return editor;
}
function summaryCard(page) {
  return page.getByText('Batch Summary', { exact: true }).locator('..').locator('..');
}
async function expectSummaryAmounts(page, batch) {
  const summary = summaryCard(page);
  for (const [label, value] of [['Total amount', batch.total_amount], ['Total fee', batch.total_fee_amount], ['Grand total', batch.grand_total]]) {
    const amount = Number(value).toFixed(2).replace('.', '[,.]');
    await expect(summary).toContainText(new RegExp(label + '\\s*R\\s*' + amount, 'i'));
  }
}
function invoiceEditor(page) {
  return page.getByRole('dialog', { name: 'Edit invoice data' });
}

// Setup/readback uses the same authenticated session as the browser. Mutations
// only target the disposable invoice or draft created in its own scenario.
function stageHeaders() {
  if (!activeTokenPair?.access_token) throw Error('Invoice test session not authenticated');
  return { Authorization: activeTokenPair.access_token, Accept: 'application/json' };
}
async function apiCall(request, method, route, { data, params, multipart } = {}) {
  const response = await request[method](process.env.PLATFORM_API_BASE_URL + '/v1/payout-platform/' + route, {
    headers: stageHeaders(), ...(data ? { data } : {}), ...(params ? { params } : {}), ...(multipart ? { multipart } : {}),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body, result: body.result, error: body.error };
}
async function apiOk(request, method, route, options) {
  const r = await apiCall(request, method, route, options);
  await expect(r.response, route).toBeOK();
  return r.result;
}
async function readInvoice(request, uuid) {
  const list = await apiOk(request, 'get', 'invoice-inbox/list', { params: { limit: 100, include_archived: true } });
  const doc = list.list.find(x => x.invoice_inbox_uuid === uuid);
  expect(doc, 'exact invoice UUID must exist').toBeTruthy();
  return doc;
}
async function readBatch(request, uuid) {
  return (await apiOk(request, 'get', 'batch/get-by-uuid', { params: { batch_uuid: uuid, include_items: true } })).batch;
}
function draftLine(batch) {
  expect(batch.status).toBe('draft');
  expect(batch.draft_line_items).toHaveLength(1);
  return batch.draft_line_items[0];
}
function assertMoney(value, expected) {
  expect(Number(value)).toBeCloseTo(Number(expected), 2);
}
function assertError(result, code) {
  expect(result.response.status()).toBe(400);
  const actual = result.error?.sub_code || result.error?.code || '';
  expect(actual).toContain(code);
}

// A genuine UTF-8 invoice and unique business identifiers keep old seeds from
// silently turning a positive scenario into a duplicate/conflict case.
function syntheticInvoice(testInfo, { supplier, bankAccount, currency = 'ZAR' } = {}) {
  const stamp = Date.now() + '-' + testInfo.parallelIndex + '-' + testInfo.retry;
  const account = bankAccount || ('620' + String(Date.now()).slice(-8));
  const name = supplier || ('Codex QA Invoice Supplier ' + stamp.replaceAll('-', ' '));
  const fileName = 'QA-INV-' + stamp + '.txt';
  const lines = [
    'TAX INVOICE', 'Invoice Number: QA-' + stamp, 'Supplier: ' + name, 'Customer: QA Sandbox',
    'Invoice Date: ' + new Date().toISOString().slice(0,10), 'Due Date: ' + new Date(Date.now()+30*86400000).toISOString().slice(0,10), 'Currency: ' + currency,
    'Description: Consulting services', 'Quantity: 1', 'Subtotal: ' + currency + ' 100.00',
    'VAT: ' + currency + ' 15.00', 'Total incl VAT: ' + currency + ' 115.00', 'Amount due: ' + currency + ' 115.00',
    'Bank: FNB', 'Account number: ' + account, 'Branch code: 250655',
  ];
  return { name: fileName, mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n') + '\n', 'utf8'), supplier: name, bankAccount: account };
}
async function uploadSynthetic(request, testInfo, options) {
  const fixture = syntheticInvoice(testInfo, options);
  const result = await apiOk(request, 'post', 'invoice-inbox/upload', {
    multipart: { file: { name: fixture.name, mimeType: fixture.mimeType, buffer: fixture.buffer } },
  });
  return { ...fixture, uuid: result.document.invoice_inbox_uuid, initialParse: result.document.parse_status };
}
async function waitParsed(request, invoice) {
  await expect.poll(async () => (await readInvoice(request, invoice.uuid)).parse_status, { timeout: 90_000, intervals: [1000, 2000, 4000] }).toBe('done');
  const doc = await readInvoice(request, invoice.uuid);
  assertMoney(doc.invoice_amount, 115);
  return doc;
}
async function createDraft(request, invoice, label) {
  const result = await apiOk(request, 'post', 'batch/create-from-invoices', {
    data: { invoice_inbox_uuids: [invoice.uuid], name: 'Codex QA ' + label + ' ' + Date.now() },
  });
  const batch = await readBatch(request, result.batch.batch_uuid);
  expect(batch.status).toBe('draft');
  return { invoice, batchUuid: batch.batch_uuid, batch };
}
async function setupDraft(page, request, testInfo, label, options) {
  await login(page, request);
  const invoice = await uploadSynthetic(request, testInfo, options);
  await waitParsed(request, invoice);
  const result = await createDraft(request, invoice, label);
  await page.goto('/payouts/' + result.batchUuid + '/draft');
  await expect(invoiceRow(page, invoice.name)).toBeVisible({ timeout: 45_000 });
  return result;
}
async function changeInvoice(request, invoice, fields) {
  const current = await readInvoice(request, invoice.uuid);
  return (await apiOk(request, 'post', 'invoice-inbox/update', {
    data: { invoice_inbox_uuid: invoice.uuid, version: current.version, ...fields },
  })).document;
}
async function updateAmount(request, batchUuid, amount) {
  const line = draftLine(await readBatch(request, batchUuid));
  return apiCall(request, 'post', 'batch/draft-line/update', {
    data: { line_uuid: line.line_uuid, amount: String(amount), reference: line.reference, internal_reference: line.internal_reference },
  });
}
async function detachAttach(request, batchUuid, invoiceUuid) {
  const original = draftLine(await readBatch(request, batchUuid));
  const payload = { batch_uuid: batchUuid, batch_line_uuid: original.line_uuid };
  await apiOk(request, 'post', 'batch-line/invoice/detach', { data: payload });
  expect(draftLine(await readBatch(request, batchUuid)).attached_invoice).toBeFalsy();
  await apiOk(request, 'post', 'batch-line/invoice/attach', { data: { ...payload, invoice_inbox_uuid: invoiceUuid } });
  const result = await readBatch(request, batchUuid);
  expect(draftLine(result).attached_invoice).toBeTruthy();
  return result;
}
async function existingBeneficiary(request, stamp, account, status) {
  const name = 'Codex QA Existing Supplier ' + stamp;
  const result = await apiOk(request, 'post', 'beneficiary/create', { data: { display_name: name, creator_comment: 'Invoice conflict control' } });
  const beneficiary = result.beneficiary?.beneficiary || result.beneficiary;
  const id = beneficiary.beneficiary_uuid;
  const created = await apiOk(request, 'post', 'beneficiary/create-destination', { data: {
    beneficiary_uuid: id, rail: 'eft', bank_identifier: 'fnb', bank_account_number: account, bank_branch_code: '250655',
  } });
  const destination = created.destination || created;
  const destinationUuid = destination.destination_uuid || destination.uuid;
  if (status === 'approved') {
    await apiOk(request, 'post', 'beneficiary/destination-change-status', { data: { destination_uuid: destinationUuid, status: 'approved' } });
  }
  const details = await apiOk(request, 'get', 'beneficiary/get-details', { params: { beneficiary_uuid: id } });
  expect(details.beneficiary.beneficiary.destinations.find(d => d.destination_uuid === destinationUuid || d.uuid === destinationUuid)?.status).toBe(status);
  return { name, id, destinationUuid };
}

test.describe('Invoice and draft-batch compatibility', () => {
  test.beforeEach(() => {
    if (process.env.PLATFORM_ENV !== 'stage') {
      throw new Error('INV-BATCH scenarios require PLATFORM_ENV=stage because they create draft batches.');
    }
    if (process.env.ALLOW_MUTATING_INVOICE_BATCH_TESTS !== 'true') {
      throw new Error('Set ALLOW_MUTATING_INVOICE_BATCH_TESTS=true to run INV-BATCH scenarios.');
    }
  });

  test('INV-BATCH-001: non-zero ZAR invoice becomes eligible and can target a draft', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    await login(page, request);
    const { row, fileName } = await uploadInvoice(page, invoiceFixture('validZar'), 'INV-BATCH-ELIGIBLE', testInfo);
    await expect(row.getByText(/^new$/i)).toBeVisible();
    await expect(row).toContainText(/R\s*[1-9]/);

    await selectInvoice(row);
    await expect(page.getByRole('button', { name: 'Create batch (1)' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Add to existing draft batch' })).toBeEnabled();

    await page.getByRole('button', { name: 'Add to existing draft batch' }).click();
    await expect(page.getByRole('heading', { name: 'Add to draft batch' })).toBeVisible();
    await expect(page.getByRole('option').first()).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.getByRole('button', { name: 'Create batch (1)' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Create batch from invoices' });
    await expect(createDialog).toBeVisible();
    await expect(createDialog.getByText(fileName, { exact: true })).toBeVisible();
    await createDialog.getByRole('button', { name: 'Create batch', exact: true }).click();
    await page.waitForURL(/\/payouts\/[^/]+\/draft/, { timeout: 45_000 });
    await expect(invoiceRow(page, fileName)).toBeVisible();
    await expect(page.getByRole('button', { name: /Send for Approval/i })).toBeVisible();
  });

  test('INV-BATCH-002: SO-4066 rejects processing invoices until parsing completes', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    await login(page, request);
    await page.goto('/invoice-inbox?page=1&limit=25');
    const invoice = await uploadSynthetic(request, testInfo);
    expect(['pending', 'processing']).toContain(invoice.initialParse);
    const early = await apiCall(request, 'post', 'batch/create-from-invoices', {
      data: { name: 'Codex QA processing gate ' + Date.now(), invoice_inbox_uuids: [invoice.uuid] },
    });
    assertError(early, 'invoice_inbox_parse_in_progress');
    // Exercise the UI guard with its own UI upload so a page reload or fast TXT parse
    // cannot invalidate the processing-state observation. The PNG is a known valid fixture.
    const uploaded = await uploadInvoice(page, invoiceFixture('validZar'), 'INV-BATCH-PROCESSING-UI', testInfo, { waitForTerminal: false });
    await expect(uploaded.row.getByText(/^parsing(?:[.…:]*)$/i)).toBeVisible();
    await expect(uploaded.row.getByRole('checkbox')).toHaveCount(0);
    await waitParsed(request, invoice);
    await waitForTerminalParse(uploaded.row);
    await expect(uploaded.row.getByRole('checkbox')).toBeEnabled();
  });

  test('INV-BATCH-003: duplicate invoice warning remains advisory', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    await login(page, request);
    const fixture = invoiceFixture('validZar');
    const first = await uploadInvoice(page, fixture, 'INV-BATCH-DUPLICATE', testInfo);
    const second = await uploadInvoice(page, fixture, 'INV-BATCH-DUPLICATE', testInfo);

    await expect(first.row.getByText(/^new$/i)).toBeVisible();
    await expect(second.row.getByText(/^new$/i)).toBeVisible();
    await expect(second.row.getByLabel('Possible duplicate of an earlier invoice')).toBeVisible();

    await selectInvoice(first.row);
    await selectInvoice(second.row);
    await expect(page.getByRole('button', { name: 'Create batch (2)' })).toBeEnabled();
    await createDraftFromSelection(page, [first.fileName, second.fileName]);
  });

  test('INV-BATCH-004: draft detail grand total must equal the list total after reattach', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid } = await setupDraft(page, request, testInfo, 'INV-BATCH-TOTALS');
    const drawer = await openLineDetails(page, invoice.name);
    await expect(drawer.getByRole('button', { name: 'Edit line', exact: true })).toBeVisible();
    const after = await detachAttach(request, batchUuid, invoice.uuid);
    assertMoney(after.total_amount, 115);
    assertMoney(after.grand_total, Number(after.total_amount) + Number(after.total_fee_amount));
    await page.reload();
    await expectSummaryAmounts(page, after);
    const batchName = await page.getByRole('heading', { name: /^Codex QA INV-BATCH-TOTALS / }).innerText();
    await page.goto('/payouts');
    // The payout list now uses an accessible grid rather than tr[id=uuid].
    const row = page.getByRole('row', { name: batchName, exact: true });
    await expect(row).toBeVisible({ timeout: 20_000 });
    const expected = Number(after.grand_total).toFixed(2).replace('.', '[,.]');
    await expect(row.getByRole('gridcell', { name: new RegExp('^R\\s*' + expected + '$') })).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp('/payouts/' + batchUuid + '/draft'));
  });

  test('INV-BATCH-005: SO-4075 permits partial allocation and rejects a fully allocated invoice', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid } = await setupDraft(page, request, testInfo, 'INV-BATCH-ALLOCATION');
    // Reduce first reservation to R50, then create a second draft with the balance.
    let result = await updateAmount(request, batchUuid, '50.00');
    await expect(result.response).toBeOK();
    assertMoney((await readInvoice(request, invoice.uuid)).remaining_amount, 65);
    const second = await createDraft(request, invoice, 'INV-BATCH-ALLOCATION-SECOND');
    assertMoney(draftLine(second.batch).amount, 65);
    const allocated = await readInvoice(request, invoice.uuid);
    assertMoney(allocated.allocated_amount, 115);
    assertMoney(allocated.remaining_amount, 0);
    expect(allocated.batch_allocations).toHaveLength(2);
    const third = await apiCall(request, 'post', 'batch/create-from-invoices', {
      data: { invoice_inbox_uuids: [invoice.uuid], name: 'Codex QA allocation excessive ' + Date.now() },
    });
    assertError(third, 'invoice_fully_allocated');
    result = await updateAmount(request, batchUuid, '50.01');
    assertError(result, 'invoice_amount_exceeded');
    assertMoney(draftLine(await readBatch(request, batchUuid)).amount, 50);
    // Preserve the original attach-to-other-draft negative and its positive control.
    // The target has its own invoice: detach it first, then attempt the already fully allocated one.
    const otherInvoice = await uploadSynthetic(request, testInfo);
    await waitParsed(request, otherInvoice);
    const other = await createDraft(request, otherInvoice, 'INV-BATCH-ATTACH-TARGET');
    const otherLine = draftLine(other.batch);
    const attachment = { batch_uuid: other.batchUuid, batch_line_uuid: otherLine.line_uuid };
    await apiOk(request, 'post', 'batch-line/invoice/detach', { data: attachment });
    const deniedAttach = await apiCall(request, 'post', 'batch-line/invoice/attach', {
      data: { ...attachment, invoice_inbox_uuid: invoice.uuid },
    });
    expect(deniedAttach.response.status()).toBe(400);
    expect(draftLine(await readBatch(request, other.batchUuid)).attached_invoice).toBeFalsy();
    await apiOk(request, 'post', 'batch-line/invoice/attach', { data: { ...attachment, invoice_inbox_uuid: otherInvoice.uuid } });
    expect(draftLine(await readBatch(request, other.batchUuid)).attached_invoice).toBeTruthy();
    await page.goto('/invoice-inbox?page=1&limit=25');
    await expect(page.getByRole('row').filter({ hasText: invoice.name })).toContainText('In batch');
  });

  test('INV-BATCH-006: reattaching an invoice refreshes every draft aggregate', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid, batch } = await setupDraft(page, request, testInfo, 'INV-BATCH-REATTACH');
    const editor = await openOnlyLineEditor(page, invoice.name);
    await expect(editor.getByRole('button', { name: 'Edit invoice' })).toBeVisible();
    const after = await detachAttach(request, batchUuid, invoice.uuid);
    assertMoney(after.total_amount, batch.total_amount);
    assertMoney(after.total_fee_amount, batch.total_fee_amount);
    assertMoney(after.grand_total, batch.grand_total);
    await page.reload();
    await expect(invoiceRow(page, invoice.name)).toBeVisible();
    await expectSummaryAmounts(page, after);
  });

  test('INV-BATCH-007: SO-3251 invoice total and explicit amount due remain independent', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid, batch } = await setupDraft(page, request, testInfo, 'INV-BATCH-WRITE-THROUGH');
    const drawer = await openLineDetails(page, invoice.name);
    await drawer.getByRole('button', { name: 'Edit invoice', exact: true }).click();
    const editor = invoiceEditor(page);
    await expect(editor).toBeVisible();
    const unlink = editor.getByRole('button', { name: /Unlink total|Link total to Subtotal \+ VAT/i });
    if (await unlink.getAttribute('aria-label') === 'Unlink total') await unlink.click();
    await editor.getByLabel('Total (incl. VAT)').fill('150.00');
    await editor.getByRole('button', { name: 'Save changes' }).click();
    await expect(editor).toBeHidden({ timeout: 30_000 });
    const updated = await readInvoice(request, invoice.uuid);
    assertMoney(updated.parsed_data.financial.total_incl_vat, 150);
    // Explicit amount due was not edited: the payment amount and aggregate stay unchanged.
    assertMoney(updated.invoice_amount, 115);
    const after = await readBatch(request, batchUuid);
    assertMoney(draftLine(after).amount, 115);
    assertMoney(after.grand_total, batch.grand_total);
    await page.reload();
    const reopened = await openLineDetails(page, invoice.name);
    await expect(reopened).toContainText(/R\s*150[,.]00/);
  });

  test('INV-BATCH-008: SO-4085 non-ZAR invoice is corrected through Edit invoice', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid } = await setupDraft(page, request, testInfo, 'INV-BATCH-USD');
    await changeInvoice(request, invoice, { currency: 'USD' });
    let line = draftLine(await readBatch(request, batchUuid));
    expect((line.validation_errors || []).map(x => x.code)).toContain('invoice_currency_not_supported');
    await page.reload();
    const recipient = await openOnlyLineEditor(page, invoice.name);
    await expect(recipient).toContainText(/Recipient and bank details are rebuilt from the attached invoice/i);
    await recipient.getByRole('button', { name: 'Edit invoice', exact: true }).click();
    const editor = invoiceEditor(page);
    await expect(editor.getByLabel('Currency')).toHaveValue(/USD/i);
    await editor.getByLabel('Currency').fill('ZAR');
    await editor.getByRole('button', { name: 'Save changes' }).click();
    await expect(editor).toBeHidden({ timeout: 30_000 });
    await expect(recipient).toBeVisible();
    line = draftLine(await readBatch(request, batchUuid));
    expect((line.validation_errors || []).map(x => x.code)).not.toContain('invoice_currency_not_supported');
    expect(line.validation_status).toBe('valid');
    assertMoney(line.amount, 115);
  });

  test('INV-BATCH-009: SO-3671 existing approved beneficiary resolves invoice bank-owner conflict', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    await login(page, request);
    const stamp = Date.now(), account = '620' + String(stamp).slice(-8);
    const beneficiary = await existingBeneficiary(request, stamp, account, 'approved');
    const { invoice, batchUuid, batch } = await setupDraft(page, request, testInfo, 'INV-BATCH-CONFLICT', { supplier: 'Codex QA Different Supplier ' + stamp, bankAccount: account });
    const before = draftLine(batch);
    expect(before.validation_errors).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'beneficiary_conflict', suggested_destination_uuid: beneficiary.destinationUuid })]));
    const drawer = await openLineDetails(page, invoice.name);
    await drawer.getByRole('button', { name: new RegExp('Use .*' + escaped(beneficiary.name)) }).click();
    const confirm = page.getByRole('dialog', { name: 'Replace recipient?' });
    await confirm.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(confirm).toBeHidden({ timeout: 30_000 });
    const after = await readBatch(request, batchUuid);
    const line = draftLine(after);
    expect(line.validation_status).toBe('valid');
    expect((line.validation_errors || []).map(x => x.code)).not.toContain('beneficiary_conflict');
    expect(line.amount).toBe(before.amount);
    expect(line.reference).toBe(before.reference);
    expect(line.internal_reference).toBe(before.internal_reference);
    assertMoney(after.grand_total, Number(after.total_amount) + Number(after.total_fee_amount));
  });

  test('INV-BATCH-010: SO-4403 blocks archive with active batch and permits archive after deletion', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid } = await setupDraft(page, request, testInfo, 'INV-BATCH-ARCHIVE');
    await page.goto('/invoice-inbox?page=1&limit=25');
    const row = page.getByRole('row').filter({ hasText: invoice.name });
    await expect(row).toContainText('In batch');
    const archive = row.getByRole('button', { name: 'Archive ' + invoice.name });
    // API guard is authoritative; a missing/disabled button does not itself prove the guard.
    const refused = await apiCall(request, 'post', 'invoice-inbox/archive', { data: { invoice_inbox_uuid: invoice.uuid } });
    expect(refused.response.status()).toBe(400);
    expect((await readInvoice(request, invoice.uuid)).status).toBe('new');
    await apiOk(request, 'post', 'batch/status/mark-deleted', { data: { batch_uuid: batchUuid } });
    const released = await readInvoice(request, invoice.uuid);
    expect(released.batch_usage_state).toBe('not_in_batch');
    assertMoney(released.remaining_amount, 115);
    await page.reload();
    await archive.click();
    const confirm = page.getByRole('dialog', { name: 'Archive invoice?' });
    await confirm.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(row).toHaveCount(0, { timeout: 30_000 });
    expect((await readInvoice(request, invoice.uuid)).status).toBe('archived');
    // The accessible switch input is visually overlaid by the React Aria control.
    // Use its real keyboard interaction, then verify both state and archived row.
    const includeArchived = page.getByRole('switch', { name: /Include archived/i });
    await includeArchived.press('Space');
    await expect(includeArchived).toBeChecked();
    await expect(row).toContainText('Archived');
    await expect(row.getByRole('checkbox')).toHaveCount(0);
  });


  test('INV-BATCH-SO5801: conflict after auto-created pending recipient must not suggest an unavailable destination', async ({ browser, request }, testInfo) => {
    const page = await freshInvoicePage(browser, request);
    const { invoice, batchUuid } = await setupDraft(page, request, testInfo, 'INV-BATCH-SO5801');
    // Reproduce the independently confirmed sequence from SO-5801 exactly.
    await changeInvoice(request, invoice, { currency: 'USD' });
    await detachAttach(request, batchUuid, invoice.uuid);
    await changeInvoice(request, invoice, { currency: 'ZAR' });
    await changeInvoice(request, invoice, { total_incl_vat: '150.00' });
    await changeInvoice(request, invoice, { supplier_name: 'Codex QA Different Supplier ' + Date.now() });
    const batch = await readBatch(request, batchUuid);
    const line = draftLine(batch);
    const conflict = (line.validation_errors || []).find(x => x.code === 'beneficiary_conflict');
    // If the root cause is fixed by re-resolving the supplier without a conflict,
    // the line, amount, and invoice relationship must still be valid.
    if (!conflict) {
      expect(line.validation_status).toBe('valid');
      assertMoney(line.amount, 115);
      expect(line.attached_invoice).toBeTruthy();
      return;
    }
    await page.reload();
    const drawer = await openLineDetails(page, invoice.name);
    const use = drawer.getByRole('button', { name: /^Use /i });
    // If a conflict remains, never offer a removed destination as an actionable choice.
    if (!conflict.suggested_destination_uuid) {
      await expect(use).toHaveCount(0);
      await expect(drawer.getByRole('button', { name: 'Edit invoice', exact: true })).toBeVisible();
      return;
    }
    const details = await apiOk(request, 'get', 'beneficiary/get-details', { params: { beneficiary_uuid: conflict.suggested_beneficiary_uuid } });
    const available = details.beneficiary.beneficiary.destinations.find(d => (d.destination_uuid || d.uuid) === conflict.suggested_destination_uuid);
    expect(available, 'SO-5801: suggested destination must still exist in the beneficiary catalog').toBeTruthy();
    expect(['pending', 'approved']).toContain(available.status);
    await use.click();
    const confirm = page.getByRole('dialog', { name: 'Replace recipient?' });
    await confirm.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(confirm).toBeHidden({ timeout: 30_000 });
    const final = draftLine(await readBatch(request, batchUuid));
    expect(final.validation_status).toBe('valid');
    assertMoney(final.amount, 115);
  });
});
