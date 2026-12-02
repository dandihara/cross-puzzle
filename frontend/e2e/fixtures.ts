import { test as base, expect } from '@playwright/test';

// Existing-user game regressions use a fully created account. The real
// first-visit screen is exercised separately in onboarding.spec.ts.
export const test = base.extend<{ existingPlayer: void }>({
  existingPlayer: [async ({ page, baseURL }, use) => {
    const headers = { Origin: baseURL! };
    expect((await page.request.post('/api/devices', { headers, data: {} })).status()).toBe(200);
    expect((await page.request.post('/api/me/onboarding', {
      headers, data: { gender: 'male', nickname: '팝친구' },
    })).status()).toBe(200);
    await use();
  }, { auto: true }],
});
export { expect };
