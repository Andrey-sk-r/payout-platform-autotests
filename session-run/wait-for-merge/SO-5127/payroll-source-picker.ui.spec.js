// WAIT FOR MERGE: SO-5127 — From Payroll: source chosen by payroll provider keys, a pay run picker shared by
// providers, payment_run_id taken as a number or a string. Browser checks on Payout App test; provider answers
// that test cannot give (SimplePay runs, PaySpace keys, odd ids) are stubbed in the browser with page.route,
// the backend is not touched. See README.md.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { test, expect, chromium, request: playwrightRequest } = require('@playwright/test');
const { PayoutApiClient } = require('../../src/api/payout-api-client');
const { requiredEnv, optionalEnv } = require('../../src/config/env');
const { resolveOtp } = require('../../src/config/otp');

test.skip(process.env.RUN_SO5127 !== 'true',
  'WAIT_FOR_MERGE_TO_REGRESS_SO-5127: provider-neutral pay run picker, regress after merge (README.md)');

const PP = '/v1/payout-platform/';
const PAY_RUN_LIST = '**/v1/payout-platform/payroll-import/pay-run-list**';
const LOAD = '**/v1/payout-platform/payroll-import/load-into-draft-batch';
const BATCH = '**/v1/payout-platform/batch/get-by-uuid**';
const CREDS = '**/v1/payout-platform/provider-credential/get-list**';
const ME = '**/v1/payout-platform/settings/me**';
const FAKE_PAYSPACE = '01a28170-0000-7000-8000-00000000a001';
const facts = {};
const note = (key, value) => { facts[key] = value; };

const testOtp = () => resolveOtp(process.env.PLATFORM_EMAIL_OTP);

const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const ok = (route, result) => json(route, 200, { meta: { route: new URL(route.request().url()).pathname }, result });
const fail500 = (route) => json(route, 500, { error: { code: 'internal', detail: 'stubbed 500' } });
const payRun = (id, name, end, extra = {}) => ({ payment_run_id: id, name, period_end_date: end,
  created_at: `${end} 10:00:00`, employee_count: 3, total_amount: '1500.00', ...extra });
const credential = (uuid, code, name, active) => ({ uuid, provider_code: code, provider_integration_uuid: uuid, name,
  client_id: '', is_active: active, created_at: '2026-12-01 10:00:00', updated_at: '2026-12-01 10:00:00',
  needs_reconnect: false, needs_reconnect_for_attachments: false });

test.describe('SO-5127 From Payroll: source choice and pay run picker', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  let api; let browser; let context; let page; let batchUuid; let simplePay; let liveBatch;
  const loadBodies = [];

  const openFromPayroll = async (uuid = batchUuid) => {
    await page.goto(`${requiredEnv('PLATFORM_BASE_URL')}/payouts/${uuid}/draft`);
    await page.getByRole('tab', { name: 'From Payroll' }).click({ timeout: 30_000 });
    await expect(page.getByText(/Import from a connected/)).toBeVisible({ timeout: 30_000 });
    // The keys arrive after the block: wait until it stops loading.
    await expect(page.getByText(/Loading (payroll|SimplePay) sources/)).toHaveCount(0, { timeout: 30_000 });
  };
  const panel = () => page.locator('section').filter({ hasText: /Import from a connected/ }).first();
  const panelText = () => panel().innerText();
  const dialog = () => page.getByRole('dialog', { name: 'Load from payroll' });
  const shot = async (name) => {
    const dir = optionalEnv('SO5127_EVIDENCE_DIR');
    if (dir) await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true, animations: 'disabled', timeout: 15_000 }).catch(() => {});
  };
  // Real batch answer with its payroll_imports replaced: the screen parses exactly what the backend would send.
  const stubBatchImports = async (imports) => {
    await page.route(BATCH, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body.result?.batch?.batch_uuid === batchUuid) body.result.batch.payroll_imports = imports;
      await route.fulfill({ response, json: body });
    });
  };
  const stubFeatures = async (codes) => {
    await page.route(ME, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.result.user.enabled_features = codes.map((code) => ({ code, name: code }));
      await route.fulfill({ response, json: body });
    });
  };
  const stubCredentials = async ({ simplepay, payspace, delayPaySpaceMs = 0 }) => {
    await page.route(CREDS, async (route) => {
      const code = new URL(route.request().url()).searchParams.get('provider_code');
      const answer = code === 'payspace' ? payspace : simplepay;
      if (code === 'payspace' && delayPaySpaceMs) await new Promise((r) => setTimeout(r, delayPaySpaceMs));
      if (answer === 500) return fail500(route);
      if (answer === undefined) return route.continue();
      return ok(route, { list: answer });
    });
  };
  const reset = async () => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.evaluate(() => localStorage.removeItem('pp.features')).catch(() => {});
  };

  test.beforeAll(async () => {
    const requestContext = await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') });
    api = new PayoutApiClient(requestContext);
    if (process.env.PLATFORM_ACCESS_TOKEN) api.accessToken = process.env.PLATFORM_ACCESS_TOKEN;
    else await api.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
    const list = (await (await api.get(`${PP}provider-credential/get-list`, { params: { limit: 100, offset: 0 } })).json()).result.list;
    simplePay = list.filter((c) => c.provider_code === 'simplepay' && c.is_active);
    test.skip(simplePay.length === 0, 'No active SimplePay credential in the organisation');

    // The browser gets its own session: a refresh token in pp.tokens, the app takes the access token itself.
    // The app rotates the refresh token; PLATFORM_BROWSER_STATE keeps the rotated one between runs (OTP once per ~6 min).
    const statePath = optionalEnv('PLATFORM_BROWSER_STATE');
    const savedState = statePath && fs.existsSync(statePath) ? statePath : undefined;
    let refreshToken = process.env.PLATFORM_BROWSER_REFRESH_TOKEN;
    if (!refreshToken && !savedState) {
      const browserApi = new PayoutApiClient(await playwrightRequest.newContext({ baseURL: requiredEnv('PLATFORM_API_BASE_URL') }));
      await browserApi.loginWithOtp({ email: requiredEnv('PLATFORM_USER_EMAIL'), password: requiredEnv('PLATFORM_USER_PASSWORD'), otpCode: testOtp() });
      refreshToken = browserApi.refreshToken;
    }
    browser = await chromium.launch();
    context = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: savedState });
    if (!savedState) await context.addInitScript((token) => {
      if (!localStorage.getItem('pp.tokens')) localStorage.setItem('pp.tokens', JSON.stringify({ refreshToken: token }));
    }, refreshToken);
    page = await context.newPage();
    page.on('pageerror', (error) => { (facts.pageErrors ||= []).push(String(error.message).slice(0, 200)); });

    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const created = await api.post(`${PP}batch/create`, { data: { name: `QA SO-5127 ${stamp}`, client_batch_reference: `QA-SO5127-${stamp}` } });
    expect(created.ok(), 'batch/create').toBeTruthy();
    batchUuid = (await created.json()).result.batch.batch_uuid;
    note('batchUuid', batchUuid);
  });

  test.afterAll(async () => {
    if (batchUuid) await api.post(`${PP}batch/status/mark-deleted`, { data: { batch_uuid: batchUuid } }).catch(() => {});
    if (optionalEnv('PLATFORM_BROWSER_STATE') && context) await context.storageState({ path: optionalEnv('PLATFORM_BROWSER_STATE') }).catch(() => {});
    await browser?.close();
    const dir = optionalEnv('SO5127_EVIDENCE_DIR');
    if (dir) fs.writeFileSync(path.join(dir, 'so5127_ui_facts.json'), JSON.stringify(facts, null, 1));
  });

  test('TC2/TC3: without pay_space the panel is SimplePay only and a rejected key fails inside the picker', async () => {
    await openFromPayroll();
    await expect(panel().getByRole('button', { name: 'Choose payment run' })).toBeVisible();
    const panelNow = await panelText();
    note('tc2Panel', panelNow);
    expect(panelNow).toContain('Import from a connected SimplePay account');
    expect(panelNow).not.toMatch(/PaySpace/i);
    const options = await panel().locator('select option').allTextContents();
    note('tc2Options', options);
    expect(options.map((o) => o.trim()).filter(Boolean).sort()).toEqual(simplePay.map((c) => c.name).sort());
    await expect(page.getByText('Upload a SimplePay XLSX file')).toBeVisible();
    await shot('tc2_flag_off_panel');

    const listAnswers = [];
    page.on('response', (r) => { if (r.url().includes('payroll-import/pay-run-list')) listAnswers.push(r.status()); });
    await page.getByRole('button', { name: 'Choose payment run' }).click();
    await expect(dialog()).toBeVisible();
    const retry = dialog().getByRole('button', { name: 'Retry' }).last();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    note('tc3Dialog', await dialog().innerText());
    await shot('tc3_picker_rejected_key');
    await retry.click();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    note('tc3DialogStillOpenAfterRetry', await dialog().isVisible());
    note('tc3PayRunListStatuses', listAnswers);
    await dialog().getByRole('button', { name: 'Close' }).click();
    await expect(dialog()).toBeHidden();
    const batch = (await (await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batchUuid } })).json()).result.batch;
    expect(batch.payroll_imports ?? []).toHaveLength(0);
    expect(batch.total_count).toBe(0);
  });

  test('TC6: batches with earlier SimplePay imports open with every import shown', async () => {
    // An older draft batch with several finished SimplePay imports (made before SO-5127: no run name, no error code).
    for (let offset = 0; offset < 1000 && !liveBatch; offset += 100) {
      const batches = (await (await api.get(`${PP}batch/get-list`, { params: { limit: 100, offset } })).json()).result.list;
      if (!batches.length) break;
      liveBatch = batches.find((b) => b.status === 'draft' && !b.deleted_at && (b.payroll_imports || []).length > 2
        && b.payroll_imports.some((i) => i.status === 'completed'));
    }
    test.skip(!liveBatch, 'No draft batch with earlier payroll imports');
    note('tc6Batch', { uuid: liveBatch.batch_uuid, imports: liveBatch.payroll_imports.map((i) => [i.payment_run_id, i.status, i.payment_run_name]) });
    await openFromPayroll(liveBatch.batch_uuid);
    await expect(page.getByText(liveBatch.name).first()).toBeVisible({ timeout: 30_000 });
    note('tc6Text', (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 1500));
    for (const item of liveBatch.payroll_imports) {
      await expect(page.getByText(item.payment_run_name || `Payment run #${item.payment_run_id}`).first()).toBeVisible();
    }
    await shot('tc6_live_batch_with_imports');
  });

  test('TC7/TC9: the batch screen shows imports with a number id, a string id, a run name and an error code', async () => {
    const base = { provider_credential_uuid: simplePay[0].uuid, started_at: '2026-12-16 10:00:00', finished_at: '2026-12-16 10:00:05',
      created_line_count: 0, skipped_line_count: 0, warning_list: null };
    await stubBatchImports([
      { ...base, import_uuid: crypto.randomUUID(), payment_run_id: 7676328, status: 'completed', created_line_count: 3,
        payment_run_name: null, error_code: null, error_sub_code: null, error_field: null },
      { ...base, import_uuid: crypto.randomUUID(), payment_run_id: '01JSO5127STRINGRUN', status: 'completed_with_errors',
        created_line_count: 2, skipped_line_count: 1, warning_list: ['One line was not added'], payment_run_name: 'QA monthly run December' },
      { ...base, import_uuid: crypto.randomUUID(), payment_run_id: '7676329', status: 'failed', error_message: 'stubbed failure',
        payment_run_name: '   ', error_code: 'invalid_value', error_sub_code: '', error_field: 'payment_run_id' },
    ]);
    await openFromPayroll();
    await page.waitForTimeout(2000);
    // "Files & Imports" is folded on a batch without lines.
    if (!(await page.getByText('Payment run #7676328').first().isVisible())) await page.getByText('Files & Imports').first().click();
    await page.waitForTimeout(1000);
    await shot('tc7_batch_imports_number_string_name');
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    note('tc7BatchText', text.slice(text.indexOf('Files & Imports'), text.indexOf('Files & Imports') + 900));
    expect(text).toContain('Payment run #7676328');
    expect(text).toContain('QA monthly run December');
    expect(text).toContain('Payment run #7676329');
    await reset();
  });

  test('TC9: an empty payment_run_id in the batch answer', async () => {
    await stubBatchImports([{ import_uuid: crypto.randomUUID(), provider_credential_uuid: simplePay[0].uuid, payment_run_id: '',
      status: 'failed', created_line_count: 0, skipped_line_count: 0, warning_list: [] }]);
    await page.goto(`${requiredEnv('PLATFORM_BASE_URL')}/payouts/${batchUuid}/draft`);
    await page.waitForTimeout(6000);
    const text = await page.locator('main').innerText().catch(() => '');
    note('tc9EmptyRunIdInBatch', { tabsVisible: await page.getByRole('tab', { name: 'From Payroll' }).isVisible(), text: text.slice(0, 400) });
    await shot('tc9_batch_empty_run_id');
    await reset();
  });

  test('TC7/TC8/TC15: the picker sorts runs, blocks loaded ones and sends the id as it came', async () => {
    const cred = simplePay[0].uuid;
    const runs = [
      payRun(7676328, 'QA run number', '2026-11-30'),
      payRun('01JSO5127STRINGRUN', 'QA run string', '2026-12-15'),
      payRun(42, 'QA run 42 loaded as a string', '2026-10-31'),
      payRun('43', 'QA run 43 failed before', '2026-09-30'),
      payRun(44, 'QA run 44 loaded by another key', '2026-08-31'),
      payRun('45', 'QA run 45 unknown status', '2026-07-31'),
      payRun('46', 'QA run 46 processing', '2026-06-30'),
      payRun('47', 'QA run 47 completed with errors', '2026-05-31'),
    ];
    const imp = (id, status, credentialUuid = cred) => ({ import_uuid: crypto.randomUUID(), provider_credential_uuid: credentialUuid,
      payment_run_id: id, status, created_line_count: 0, skipped_line_count: 0, warning_list: [] });
    await stubBatchImports([imp('42', 'completed'), imp(43, 'failed'), imp('44', 'completed', simplePay[1]?.uuid || crypto.randomUUID()),
      imp('45', 'some_new_status'), imp(46, 'processing'), imp('47', 'completed_with_errors')]);
    await page.route(PAY_RUN_LIST, (route) => ok(route, { pay_run_list: { pay_run_list: runs, provider_credential_uuid: cred } }));
    await page.route(LOAD, async (route) => {
      loadBodies.push(route.request().postDataJSON());
      await new Promise((r) => setTimeout(r, 1500));
      const real = await (await api.get(`${PP}batch/get-by-uuid`, { params: { batch_uuid: batchUuid } })).json();
      return ok(route, { batch: real.result.batch });
    });
    await openFromPayroll();
    await panel().locator('select').selectOption(cred).catch(() => {});
    await page.getByRole('button', { name: 'Choose payment run' }).click();
    await expect(dialog().getByRole('button', { name: /QA run string/ })).toBeVisible({ timeout: 30_000 });
    const names = await dialog().locator('li button div.truncate').allTextContents();
    note('tc7Order', names);
    expect(names).toEqual(runs.slice().sort((a, b) => b.period_end_date.localeCompare(a.period_end_date)).map((r) => r.name));
    const disabled = {};
    for (const r of runs) disabled[r.name] = await dialog().getByRole('button', { name: new RegExp(r.name) }).isDisabled();
    note('tc8Disabled', disabled);
    expect(disabled).toEqual({ 'QA run number': false, 'QA run string': false, 'QA run 42 loaded as a string': true,
      'QA run 43 failed before': false, 'QA run 44 loaded by another key': false, 'QA run 45 unknown status': true,
      'QA run 46 processing': true, 'QA run 47 completed with errors': true });
    await shot('tc8_picker_blocked_runs');

    // TC15: a double click on a run. Known since SO-2731: the card is disabled only after the first request starts,
    // so a fast double click sends two requests; the backend keeps one import (SO-5122 TC9). Recorded, not asserted.
    await dialog().getByRole('button', { name: /QA run string/ }).dblclick();
    await expect(dialog()).toBeHidden({ timeout: 30_000 });
    note('tc15LoadRequestsOnDoubleClick', loadBodies.length);
    const afterDouble = loadBodies.length;
    await page.getByRole('button', { name: 'Choose payment run' }).click();
    await dialog().getByRole('button', { name: /QA run number/ }).click();
    await expect(dialog()).toBeHidden({ timeout: 30_000 });
    note('tc7LoadBodies', loadBodies);
    expect(loadBodies).toHaveLength(afterDouble + 1);
    expect(loadBodies[0]).toMatchObject({ batch_uuid: batchUuid, provider_credential_uuid: cred,
      payroll_list: [{ payment_run_id: '01JSO5127STRINGRUN' }], add_other_payment_method_lines: true });
    expect(loadBodies.at(-1).payroll_list[0].payment_run_id).toBe(7676328);
    await reset();
  });

  test('TC9: a pay run list with an id the schema refuses fails inside the picker only', async () => {
    const cred = simplePay[0].uuid;
    const results = {};
    for (const bad of ['', ' 42', 1.5, null, 'a b']) {
      await page.route(PAY_RUN_LIST, (route) => ok(route, { pay_run_list: {
        pay_run_list: [payRun(bad, 'QA bad id run', '2026-12-01'), payRun(7676328, 'QA good run', '2026-11-30')], provider_credential_uuid: cred } }));
      await openFromPayroll();
      await page.getByRole('button', { name: 'Choose payment run' }).click();
      await expect(dialog()).toBeVisible();
      await page.waitForTimeout(2500);
      results[JSON.stringify(bad)] = { retry: await dialog().getByRole('button', { name: 'Retry' }).last().isVisible(),
        goodRunShown: await dialog().getByText('QA good run').isVisible(), pageAlive: await page.getByRole('tab', { name: 'From Payroll' }).isVisible(),
        text: (await dialog().innerText()).replace(/\s+/g, ' ').slice(0, 160) };
      await dialog().getByRole('button', { name: 'Close' }).click();
      await page.unroute(PAY_RUN_LIST);
    }
    note('tc9BadIds', results);
    for (const r of Object.values(results)) expect(r).toMatchObject({ retry: true, goodRunShown: false, pageAlive: true });
    await reset();
  });

  const PAY_SPACE_CASES = {
    notConnected: { answer: (sp) => ({ simplepay: sp, payspace: [] }), expected: ['PaySpace is not connected yet.', 'Connect PaySpace'] },
    payspaceActive: { answer: (sp, ps) => ({ simplepay: sp, payspace: [ps.active] }), expected: [] },
    payspaceInactive: { answer: (sp, ps) => ({ simplepay: sp, payspace: [ps.inactive] }), expected: ['Your PaySpace key is inactive.', 'Open Settings'] },
    payspace500: { answer: (sp) => ({ simplepay: sp, payspace: 500 }), expected: ["PaySpace keys couldn't be loaded"] },
    simplepay500: { answer: (sp, ps) => ({ simplepay: 500, payspace: [ps.active] }), expected: ["SimplePay keys couldn't be loaded"] },
    both500: { answer: () => ({ simplepay: 500, payspace: 500 }), expected: [] },
    none: { answer: () => ({ simplepay: [], payspace: [] }), expected: ['No payroll account connected yet.', 'Connect payroll'] },
    onlyInactivePaySpace: { answer: (sp, ps) => ({ simplepay: [], payspace: [ps.inactive] }), expected: ['Your PaySpace key is inactive.'] },
  };
  const paySpaceKeys = () => ({ active: credential(FAKE_PAYSPACE, 'payspace', 'QA PaySpace company key', true),
    inactive: credential(FAKE_PAYSPACE, 'payspace', 'QA PaySpace off', false) });
  const simplePayKeys = () => simplePay.map((c) => credential(c.uuid, 'simplepay', c.name, true));
  const sourceBlock = () => page.locator('section').filter({ hasText: 'Import from a connected payroll account' }).first();

  for (const [name, { answer, expected }] of Object.entries(PAY_SPACE_CASES)) {
    test(`TC4/TC10: with pay_space, keys answer "${name}" (stubbed keys)`, async () => {
      await stubFeatures(['employees', 'simple_pay', 'pay_space']);
      await stubCredentials(answer(simplePayKeys(), paySpaceKeys()));
      try {
        await openFromPayroll();
        await page.waitForTimeout(1000);
        const text = (await sourceBlock().innerText()).replace(/\s+/g, ' ');
        const options = (await sourceBlock().locator('select option').allTextContents()).map((o) => o.trim()).filter(Boolean);
        note(`tc10_${name}`, { text, options,
          continueEnabled: await sourceBlock().getByRole('button', { name: 'Choose payment run' }).isEnabled({ timeout: 2000 }).catch(() => null) });
        if (['notConnected', 'payspaceActive', 'both500'].includes(name)) await shot(`tc10_${name}`);
        for (const piece of expected) expect(text).toContain(piece);
        if (name === 'notConnected') expect(options.sort()).toEqual(simplePay.map((c) => c.name).sort());
        if (name === 'payspaceActive') expect(options).toContain('QA PaySpace company key');
      } finally {
        await reset();
      }
    });
  }

  test('TC10: a slow PaySpace answer keeps one spinner for the block (stubbed keys)', async () => {
    await stubFeatures(['employees', 'simple_pay', 'pay_space']);
    await stubCredentials({ simplepay: simplePayKeys(), payspace: [paySpaceKeys().active], delayPaySpaceMs: 5000 });
    try {
      await page.goto(`${requiredEnv('PLATFORM_BASE_URL')}/payouts/${batchUuid}/draft`);
      await page.getByRole('tab', { name: 'From Payroll' }).click({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      const early = (await sourceBlock().innerText()).replace(/\s+/g, ' ');
      await page.waitForTimeout(6000);
      const late = (await sourceBlock().innerText()).replace(/\s+/g, ' ');
      note('tc10Slow', { early, late });
      expect(early).toContain('Loading payroll sources');
      expect(early).not.toContain('SimplePay original');
    } finally {
      await reset();
    }
  });

  test('TC4: Connect PaySpace opens the integrations settings with the way back (stubbed keys)', async () => {
    await stubFeatures(['employees', 'simple_pay', 'pay_space']);
    await stubCredentials({ simplepay: simplePayKeys(), payspace: [] });
    try {
      await openFromPayroll();
      await sourceBlock().getByRole('button', { name: 'Connect PaySpace' }).click();
      await page.waitForURL(/settings\/integrations/, { timeout: 15_000 });
      const url = new URL(page.url());
      note('tc4ConnectUrl', url.pathname + url.search);
      expect(decodeURIComponent(url.search)).toContain(batchUuid);
    } finally {
      await reset();
    }
  });

  test('TC14: narrow widths and a long PaySpace key name (stubbed keys)', async () => {
    const longName = `QA PaySpace ${'very long company name '.repeat(4)}`.slice(0, 80);
    await stubFeatures(['employees', 'simple_pay', 'pay_space']);
    await stubCredentials({ simplepay: simplePayKeys(), payspace: [credential(FAKE_PAYSPACE, 'payspace', longName, true)] });
    const seen = {};
    try {
      // Known before SO-5127: the draft batch page is wider than the screen below ~570 px (.app-layout__content scrolls
      // sideways at 390 px), so the list of sources is held to the screen from 768 px; 390 px is recorded.
      for (const width of [768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await openFromPayroll();
        await sourceBlock().locator('button').first().click();
        await page.waitForTimeout(800);
        seen[width] = await page.evaluate((name) => {
          const hidden = (e) => { for (let x = e; x; x = x.parentElement) { const st = getComputedStyle(x);
            if (st.clip === 'rect(0px, 0px, 0px, 0px)' || st.clipPath === 'inset(50%)' || x.classList.contains('sr-only')) return true; } return false; };
          const section = [...document.querySelectorAll('section')].find((s) => s.innerText.includes('Import from a connected payroll account'));
          const box = section.getBoundingClientRect();
          const outside = [...section.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect();
            return r.width > 2 && !hidden(e) && (r.right > box.right + 1 || r.left < box.left - 1); }).map((e) => e.tagName);
          const listbox = document.querySelector('[role=listbox]')?.getBoundingClientRect();
          const option = [...document.querySelectorAll('[title]')].find((e) => e.getAttribute('title') === name);
          const content = document.querySelector('.app-layout__content');
          return { outside: outside.slice(0, 5), listboxInScreen: listbox ? listbox.left >= 0 && listbox.right <= innerWidth : null,
            longNameTitle: !!option, pageOverflow: content ? content.scrollWidth - content.clientWidth : null };
        }, longName);
        await shot(`tc14_${width}_sources_open`);
        await page.keyboard.press('Escape');
      }
      note('tc14Widths', seen);
      expect(seen[768]).toMatchObject({ outside: [], listboxInScreen: true, longNameTitle: true, pageOverflow: 0 });
      expect(seen[390].outside).toEqual([]);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await reset();
    }
  });

  test('TC4/TC5: pay_space switched on for the organisation and back off (config override)', async () => {
    test.skip(optionalEnv('ALLOW_ORG_CONFIG_OVERRIDE') !== 'true', 'Set ALLOW_ORG_CONFIG_OVERRIDE=true to switch pay_space on for a short window');
    const orgUuid = requiredEnv('SOLMATE_ORGANISATION_UUID');
    const orgApi = await playwrightRequest.newContext({ baseURL: requiredEnv('ORG_API_BASE_URL') });
    const login = await orgApi.post('/v1/auth/login', { data: { login: requiredEnv('ORG_API_LOGIN'), password: requiredEnv('ORG_API_PASSWORD') } });
    expect(login.ok(), 'Org API login').toBeTruthy();
    const orgToken = (await login.json()).result.access_token;
    const hermesHeaders = () => {
      const traceId = crypto.randomUUID(); const timestamp = new Date().toISOString();
      return { 'Api-User': 'hermes_service', 'X-Trace-Id': traceId, 'X-Timestamp': timestamp,
        'Api-Key': crypto.createHmac('sha256', requiredEnv('HERMES_SERVICE_SECRET')).update(`${traceId}\n${timestamp}`).digest('hex') };
    };
    const getConfig = async () => (await (await orgApi.post('/v1/hermes-service/organisation/get-config',
      { headers: hermesHeaders(), data: { organisation_uuid: orgUuid } })).json()).result.config;
    const restore = async () => {
      for (const delay of [0, 1000, 3000]) {
        await new Promise((r) => setTimeout(r, delay));
        const r = await orgApi.post('/v1/integration-test/organisation/restore-config',
          { headers: { Authorization: `Bearer ${orgToken}` }, data: { organisation_uuid: orgUuid } });
        if (r.status() === 200) return;
      }
      throw new Error('restore-config did not answer 200');
    };
    const fileValue = (await getConfig()).payout_config.features_config.pay_space?.enabled ?? false;
    test.skip(fileValue === true, 'pay_space is already on for the organisation');
    const config = await getConfig();
    config.organisation_uuid = orgUuid;
    config.payout_config.features_config.pay_space = { ...(config.payout_config.features_config.pay_space || {}), enabled: true };
    try {
      const updated = await orgApi.post('/v1/integration-test/organisation/update-config',
        { headers: { Authorization: `Bearer ${orgToken}` }, data: { organisation_uuid: orgUuid, organisation_config: JSON.stringify(config) } });
      expect(updated.status(), `update-config: ${await updated.text()}`).toBe(200);
      note('tc4OverrideAt', new Date().toISOString());
      // The override reaches settings/me with a short delay (seen up to a few seconds): poll it.
      let me = [];
      for (let i = 0; i < 10 && !me.includes('pay_space'); i += 1) {
        if (i) await new Promise((r) => setTimeout(r, 1500));
        me = (await (await api.get(`${PP}settings/me`)).json()).result.user.enabled_features.map((f) => f.code);
      }
      note('tc4FeaturesOn', me);
      expect(me).toContain('pay_space');
      await openFromPayroll();
      await expect(page.getByText('Import from a connected payroll account')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      const section = page.locator('section').filter({ hasText: 'Import from a connected payroll account' }).first();
      note('tc4Panel', (await section.innerText()).replace(/\s+/g, ' '));
      await shot('tc4_flag_on_live');
      await expect(section.getByText('PaySpace is not connected yet.')).toBeVisible();
      await section.getByRole('button', { name: 'Choose payment run' }).click();
      await expect(dialog().getByRole('button', { name: 'Retry' }).last()).toBeVisible({ timeout: 30_000 });
      await dialog().getByRole('button', { name: 'Close' }).click();
    } finally {
      await restore();
      note('tc5RestoredAt', new Date().toISOString());
    }
    expect((await getConfig()).payout_config.features_config.pay_space?.enabled ?? false).toBe(false);
    let meOff = ['pay_space'];
    for (let i = 0; i < 10 && meOff.includes('pay_space'); i += 1) {
      if (i) await new Promise((r) => setTimeout(r, 1500));
      meOff = (await (await api.get(`${PP}settings/me`)).json()).result.user.enabled_features.map((f) => f.code);
    }
    note('tc5FeaturesOff', meOff);
    expect(meOff).not.toContain('pay_space');
    // The app caches the features in pp.features: a reload has to bring the SimplePay-only panel back.
    note('tc5CachedFeaturesBeforeReload', await page.evaluate(() => localStorage.getItem('pp.features')));
    await openFromPayroll();
    await page.waitForTimeout(2000);
    const panelNow = await panelText();
    note('tc5PanelAfterRestore', panelNow.replace(/\s+/g, ' '));
    note('tc5CachedFeaturesAfterReload', await page.evaluate(() => localStorage.getItem('pp.features')));
    await shot('tc5_flag_back_off');
    expect(panelNow).toContain('Import from a connected SimplePay account');
  });
});
