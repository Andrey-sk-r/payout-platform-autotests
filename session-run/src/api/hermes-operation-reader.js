// Read-only independent evidence for synthetic SO-2705 STG operations.
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const { resolveOtp } = require('../config/otp');
// SO2705_ENV_FILE is a local env file with HERMES_SO2705_* and PAYOUT_SO2705_* of the epic stand.
const routes = { phone_withdraw: 'phone-withdraw-list', payshapid: 'payshapid-operation-list', eft_withdraw: 'eft-withdraw-list' };
async function openHermesOperations() {
  if (process.env.SO2705_READ_HERMES_OPS !== 'true' || !process.env.SO2705_ENV_FILE) throw Error('Hermes STG scope not verified');
  const raw = fs.readFileSync(process.env.SO2705_ENV_FILE, 'utf8');
  const read = key => raw.split(/\r?\n/).find(x => x.startsWith(key + '='))?.slice(key.length+1).trim().replace(/^(['"])(.*)\1$/,'$2') || '';
  const org = read('PAYOUT_SO2705_ORGANISATION_UUID');
  if (!org || process.env.SOLMATE_ORGANISATION_UUID !== org ||
      new URL(process.env.PLATFORM_API_BASE_URL).hostname !== new URL(read('PAYOUT_SO2705_API_URL')).hostname) throw Error('Hermes STG scope not verified');
  const base = read('HERMES_SO2705_URL');
  if (!new URL(base).hostname.startsWith('hermes-so2705.')) throw Error('Wrong Hermes scope');
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/admin/login', base).href,{waitUntil:'domcontentloaded',timeout:20000});
    await page.locator('input[name=email][type=email]').fill(read('HERMES_SO2705_LOGIN'));
    await page.locator('#button-otp-email').click();
    await page.locator('input[name=otp]').waitFor({timeout:20000});
    const otp=resolveOtp(read('HERMES_SO2705_OTP'));
    if(!otp) throw Error('Missing Hermes test OTP');
    await page.locator('input[name=password]').fill(read('HERMES_SO2705_PASSWORD'));
    await page.locator('input[name=otp]').fill(otp);
    await page.locator('#button-login').click();
    await page.waitForLoadState('domcontentloaded');
    return {
      async get(type,id) {
        if (!routes[type] || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) throw Error('Invalid operation type/UUID');
        const url=new URL('/admin/'+routes[type],base);
        url.searchParams.set('filter[uuid]',id);
        await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});
        const row=page.locator('tbody tr').filter({hasText:id});
        await row.waitFor({timeout:15000});
        if(await row.count()!==1) throw Error('Operation UUID is not unique');
        const headers=await page.locator('thead th').evaluateAll(a=>a.map(x=>x.innerText.trim().split('\n').map(s=>s.trim()).filter(Boolean).slice(-1)[0]||''));
        const cells=await row.locator('td').evaluateAll(a=>a.map(x=>x.innerText.trim()));
        if(headers.length!==cells.length || !cells.includes(id)) throw Error('Exact operation row not verified');
        return Object.fromEntries(headers.map((h,i)=>[h===id?'UUID':h,cells[i]]));
      },
      close: ()=>browser.close()
    };
  } catch(e) { await browser.close(); throw e; }
}
module.exports={openHermesOperations};

