// WAIT FOR MERGE: SO-4880 — the password step answers 429 over the budget of the e-mail.
const { test, expect } = require('@playwright/test');

test.skip(process.env.RUN_SO4880 !== 'true', 'WAIT_FOR_MERGE_TO_REGRESS_SO-4880: see README.md');

const URL = '/v1/payout-platform/auth/request-otp-email';
const BUDGET = Number(process.env.SO4880_BUDGET || 100); // rate_limit.payout_platform.auth_password, per minute

test('SO-4880: over the budget the password step answers 429, another e-mail is free', async ({ request }) => {
  const email = `qa-so4880-${Date.now()}@example.test`; // unknown e-mail: same count, nobody gets locked out
  const attempt = async (address) => {
    const response = await request.post(URL, { data: { email: address, password: 'wrong' } });
    return { http: response.status(), code: (await response.json()).error?.code, retry: response.headers()['retry-after'] };
  };
  // The budget is counted per calendar minute, start at its beginning. The IP limit allows 10 at once.
  await new Promise((resolve) => setTimeout(resolve, (61 - new Date().getSeconds()) * 1000));
  const answers = [];
  while (answers.length < BUDGET + 8) answers.push(...await Promise.all(Array.from({ length: 8 }, () => attempt(email))));
  const refused = answers.filter((a) => a.http === 429);
  expect(answers.filter((a) => a.http === 400 && a.code === 'auth')).toHaveLength(BUDGET);
  expect(refused).toHaveLength(answers.length - BUDGET);
  expect(refused.every((a) => a.code === 'rate_limit_exceeded' && Number(a.retry) > 0)).toBe(true);
  expect((await attempt(email.toUpperCase())).http, 'letter case does not reset the budget').toBe(429);
  expect((await attempt(`other-${email}`)).http).toBe(400);
});
