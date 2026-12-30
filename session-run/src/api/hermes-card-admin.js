const { chromium, expect } = require('@playwright/test');
const { requiredEnv } = require('../config/env');
const { resolveOtp } = require('../config/otp');

// Payout API can only block a card. Unblocking is an operator action, so it goes through Hermes.
async function releaseCardStopBlockInHermes({ customerUuid, cardUuid }) {
  const baseUrl = requiredEnv('HERMES_BASE_URL').replace(/\/+$/, '');
  const browser = await chromium.launch({ headless: process.env.PLAYWRIGHT_HEADED !== 'true' });

  try {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/admin/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('input[name="email"][type="email"]').fill(requiredEnv('HERMES_LOGIN'));
    await page.locator('#button-otp-email').click();
    await page.locator('input[name="otp"]').waitFor({ timeout: 20_000 });
    await page.locator('input[name="password"]').fill(requiredEnv('HERMES_PASSWORD'));
    await page.locator('input[name="otp"]').fill(resolveOtp(requiredEnv('HERMES_OTP')));
    await page.locator('#button-login').click();
    await page.waitForURL((url) => !url.pathname.endsWith('/login'), { timeout: 20_000 });

    await page.goto(`${baseUrl}/admin/organisation-customer-list/${customerUuid}/tab/card-list`, {
      waitUntil: 'domcontentloaded',
    });
    const modalId = `release-blocks-${cardUuid}`;
    const releaseButton = page.locator(`button[data-modal-toggle-key-value="${modalId}"]`);
    await expect(releaseButton, `Hermes "Release Blocks" button for card ${cardUuid}`).toBeVisible({ timeout: 15_000 });
    await releaseButton.click();

    // Release only the block set by this API, not blocks added by an operator or the provider.
    const form = page.locator(`#screen-modal-form-${modalId}`);
    await form.locator('input[type="checkbox"][placeholder^="stop"][placeholder*="Org API"]').check({ timeout: 10_000 });
    await form.locator('textarea[name="release_reason"]').fill('Payout autotest: restore the card after the block test');
    await form.locator(`#submit-modal-${modalId}`).click();
    await expect(releaseButton, `card ${cardUuid} has no blocks in Hermes`).toBeHidden({ timeout: 20_000 });
  } finally {
    await browser.close();
  }
}

module.exports = { releaseCardStopBlockInHermes };
