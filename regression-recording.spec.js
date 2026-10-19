import { test, expect } from '@playwright/test';

/**
 * Cleaned version of the manual regression recorded with Playwright Codegen.
 *
 * The raw recording contained credentials, one-time codes, repeated clicks,
 * accidental keyboard input, generated element ids, and destructive actions.
 * It has intentionally been converted into an opt-in regression template.
 *
 * Required variables:
 *   PAYOUT_EMAIL
 *   PAYOUT_PASSWORD
 *   PAYOUT_OTP
 *
 * Optional test-data variables are documented in the relevant scenarios.
 * Set RUN_RECORDED_REGRESSION=1 to enable these tests. Mutating scenarios also
 * require ALLOW_PREPROD_MUTATIONS=1.
 */

const baseURL = process.env.PAYOUT_BASE_URL
  ?? 'https://payout.preprod.olympusmobile.co.za';
const hermesURL = process.env.HERMES_BASE_URL
  ?? 'https://hermes-lightweight.olympus.preprod2.solcard.co.za/admin';

const regressionEnabled = process.env.RUN_RECORDED_REGRESSION === '1';
const mutationsEnabled = process.env.ALLOW_PREPROD_MUTATIONS === '1';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function login(page) {
  await page.goto(`${baseURL}/login?redirect=%2Fdashboard`);
  await page.getByRole('textbox', { name: 'Email*' }).fill(required('PAYOUT_EMAIL'));
  await page.getByRole('textbox', { name: 'Password*' }).fill(required('PAYOUT_PASSWORD'));
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByRole('textbox').last().fill(required('PAYOUT_OTP'));
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('Recorded manual regression — cleaned template', () => {
  test.skip(
    !regressionEnabled,
    'Opt in explicitly with RUN_RECORDED_REGRESSION=1.',
  );

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('dashboard and primary navigation', async ({ page }) => {
    await test.step('Open approvals from the dashboard', async () => {
      await page.getByRole('link', { name: /payout batches pending/i }).click();
      await expect(page).toHaveURL(/\/approvals/);
    });

    await test.step('Open employee cards', async () => {
      await page.getByRole('link', { name: 'Employee Cards' }).click();
      await expect(page).toHaveURL(/\/employee-cards/);
    });

    await test.step('Open beneficiaries', async () => {
      await page.getByRole('link', { name: 'Beneficiaries' }).click();
      await expect(page).toHaveURL(/\/beneficiaries/);
    });

    await test.step('Open payouts and invoice inbox', async () => {
      await page.getByRole('link', { name: 'Payouts' }).click();
      await expect(page).toHaveURL(/\/payouts/);
      await page.getByRole('link', { name: 'Invoice Inbox' }).click();
      await expect(page).toHaveURL(/\/invoice-inbox/);
    });
  });

  test('employee card details and filtering', async ({ page }) => {
    const employeeCardReference = required('EMPLOYEE_CARD_REFERENCE');

    await page.getByRole('link', { name: 'Employee Cards' }).click();
    await page.getByRole('button', { name: /Card status/i }).click();
    await page.getByRole('option', { name: 'Active' }).click();
    await page.getByRole('gridcell', { name: employeeCardReference }).click();

    for (const tab of ['Overview', 'KYC', 'Documents', 'Phone', 'Card', 'Transactions', 'Audit Log']) {
      await page.getByText(tab, { exact: true }).click();
    }
  });

  test('block card in payout portal and unblock it in Hermes', async ({ page, context }) => {
    test.skip(
      !mutationsEnabled,
      'This scenario changes card state; opt in with ALLOW_PREPROD_MUTATIONS=1.',
    );

    const employeeCardURL = required('EMPLOYEE_CARD_URL');
    const customerPhone = required('HERMES_CUSTOMER_PHONE');

    await page.goto(employeeCardURL);
    await page.getByText('Card', { exact: true }).click();
    await page.getByText('Block Card').click();
    await page.getByRole('button', { name: /Select a reason/i }).click();
    await page.getByRole('option', { name: 'Lost' }).click();
    await page.getByRole('button', { name: 'Confirm Block' }).click();

    const hermes = await context.newPage();
    await hermes.goto(`${hermesURL}/login`);
    await hermes.getByRole('textbox', { name: /Enter your email/i })
      .fill(required('HERMES_EMAIL'));
    await hermes.getByRole('textbox', { name: /Enter your password/i })
      .fill(required('HERMES_PASSWORD'));
    await hermes.getByRole('button', { name: /Send OTP/i }).click();
    await hermes.getByRole('textbox', { name: '________' }).fill(required('HERMES_OTP'));
    await hermes.getByRole('button', { name: 'Login' }).click();
    await hermes.getByRole('link', { name: 'Org Customer' }).click();
    await hermes.getByRole('link', { name: 'Blocking Status History' }).click();
    await hermes.getByRole('link', { name: customerPhone }).first().click();
    await hermes.locator('#post-form').getByRole('link', { name: 'Card' }).click();
    await hermes.getByRole('button', { name: 'UnBlock' }).first().click();
    await hermes.locator('#confirm-dialog').getByRole('button', { name: 'UnBlock' }).click();
  });

  test('employee onboarding, KYC, profile editing, and card allocation', async ({ page }) => {
    test.skip(
      !mutationsEnabled,
      'This scenario creates and edits an employee; opt in with ALLOW_PREPROD_MUTATIONS=1.',
    );

    await page.getByRole('link', { name: 'Employee Cards' }).click();
    await page.getByRole('button', { name: 'New Employee' }).click();
    await page.getByRole('textbox', { name: 'First Name*' }).fill(required('EMPLOYEE_FIRST_NAME'));
    await page.getByRole('textbox', { name: 'Last Name*' }).fill(required('EMPLOYEE_LAST_NAME'));
    await page.getByRole('textbox', { name: 'Date of Birth*' }).fill(required('EMPLOYEE_DOB'));
    await page.getByRole('combobox', { name: 'Nationality*' }).fill(required('EMPLOYEE_NATIONALITY'));
    await page.getByRole('combobox', { name: 'Nationality*' }).press('Enter');
    await page.getByRole('textbox', { name: 'ID Number*' }).fill(required('EMPLOYEE_ID_NUMBER'));
    await page.getByRole('textbox', { name: 'Expiry Date*' }).fill(required('EMPLOYEE_ID_EXPIRY'));
    await page.getByRole('button', { name: 'Save as Draft' }).click();

    // File upload is deliberately left explicit: provide a valid KYC file path.
    await page.locator('input[type="file"]').setInputFiles(required('KYC_DOCUMENT_PATH'));
    await page.getByRole('button', { name: 'Submit for KYC' }).click();

    await page.getByText('Card', { exact: true }).click();
    await page.getByRole('button', { name: 'Allocate Card' }).click();
    await page.getByRole('textbox', { name: /Tracking ID/i }).fill(required('CARD_TRACKING_ID'));
    await page.getByLabel('Allocate Card').getByRole('button', { name: 'Allocate Card' }).click();
  });

  test('beneficiary lifecycle and payout creation paths', async ({ page }) => {
    test.skip(
      !mutationsEnabled,
      'This scenario creates beneficiaries and payouts; opt in with ALLOW_PREPROD_MUTATIONS=1.',
    );

    await test.step('Create and approve an EFT destination', async () => {
      await page.getByRole('link', { name: 'Beneficiaries' }).click();
      await page.getByRole('button', { name: 'Add' }).click();
      await page.getByRole('button', { name: /Select payment method/i }).click();
      await page.getByRole('option', { name: 'EFT' }).click();
      await page.getByRole('button', { name: /Select bank/i }).click();
      await page.getByRole('option', { name: required('BENEFICIARY_BANK') }).click();
      await page.getByRole('textbox', { name: 'Account number*' })
        .fill(required('BENEFICIARY_ACCOUNT_NUMBER'));
      await page.getByRole('button', { name: 'Create & Approve' }).click();
    });

    await test.step('Create payout for an existing beneficiary', async () => {
      await page.getByRole('link', { name: 'Payouts' }).click();
      await page.getByRole('button', { name: 'Create Payout' }).click();
      await page.getByRole('combobox', { name: 'Search Beneficiary' })
        .fill(required('PAYOUT_BENEFICIARY'));
      await page.getByText(required('PAYOUT_BENEFICIARY'), { exact: false }).first().click();
      await page.getByRole('textbox', { name: 'Amount*' }).fill(required('PAYOUT_AMOUNT'));
      await page.getByRole('textbox', { name: 'Reference', exact: true })
        .fill(required('PAYOUT_REFERENCE'));
      await page.getByRole('button', { name: 'Add Recipient' }).click();
    });

    await test.step('Exercise the CSV and payroll paths', async () => {
      await page.getByRole('tab', { name: 'Upload File' }).click();
      await page.locator('input[type="file"]').setInputFiles(required('PAYOUT_CSV_PATH'));
      await page.getByRole('tab', { name: 'From Payroll' }).click();
      await page.getByRole('button', { name: 'Continue' }).click();
    });

    await test.step('Send the batch for approval', async () => {
      await page.getByRole('button', { name: 'Send for Approval' }).click();
      await page.getByRole('link', { name: 'Approvals' }).click();
      await expect(page).toHaveURL(/\/approvals/);
    });
  });

  test('payout page exposes the expected theme controls', async ({ page }) => {
    await page.getByRole('link', { name: 'Payouts' }).click();
    await expect(page.getByRole('heading', { name: 'Payouts' })).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Theme switcher' })).toBeVisible();
  });
});
