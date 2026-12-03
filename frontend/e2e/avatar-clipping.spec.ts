import { test, expect } from './fixtures';

test('changing lower clothes preserves the face and shirt; SVG clipping resolves in the browser', async ({ page }) => {
  const look = { gender: 'male', hair: 'short', outfit: 'vest', bottom: 'navy-shorts', shoes: 'white-sneakers',
    hat: 'none', hair_color: 'natural', eyewear: 'none', neckwear: 'none', gloves: 'none', held: 'none' };
  // The auto-onboarded fixture has not navigated its page yet.
  await page.goto('/');
  const origin = new URL(page.url()).origin;
  async function upperBody(bottom: string, shoes: string) {
    const response = await page.request.patch('/api/me', { headers: { Origin: origin }, data: { ...look, bottom, shoes } });
    expect(response.ok()).toBeTruthy();
    await page.reload();
    const avatar = page.locator('[data-artwork="ready"] .hero-avatar');
    await expect(avatar).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const box = (await avatar.boundingBox())!;
    return page.screenshot({ animations: 'disabled', clip: { x: box.x, y: box.y, width: box.width, height: box.height * .64 } });
  }
  const original = await upperBody('navy-shorts', 'white-sneakers');
  const changed = await upperBody('vintage', 'vintage');
  expect(changed.equals(original)).toBe(true);
  const clips = await page.locator('.hero-avatar g[clip-path]').evaluateAll(nodes => nodes.map(node => ({
    reference: node.getAttribute('clip-path'), resolved: getComputedStyle(node).clipPath,
  })));
  expect(clips.length).toBeGreaterThanOrEqual(3);
  expect(clips.every(clip => clip.resolved !== 'none')).toBe(true);
});
