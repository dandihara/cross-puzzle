import { test, expect } from './fixtures';

test('cold lobby waits for profile and all visible artwork, then appears together', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let requested!: () => void;
  const seen = new Promise<void>(resolve => { requested = resolve; });
  await page.route('**/assets/human-bases-v1.png', async route => {
    requested();
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await seen;
  await expect(page.locator('.lobby-loading')).toBeVisible();
  await expect(page.locator('.lobby-shell')).toBeHidden();
  release();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.lobby-loading')).toHaveCount(0);
  await expect(page.locator('.game-cabinet')).toHaveCount(3);
  await page.getByRole('button', {name:'내 아바타 꾸미기', exact:true}).first().click();
  const stylebook = page.getByRole('button', {name:'스타일북', exact:true});
  await stylebook.click();
  await expect(stylebook).toHaveAttribute('aria-expanded','true');
  await expect(stylebook).toHaveText('스타일북');
  await stylebook.click();
  await expect(stylebook).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('.cosmetic-shop')).not.toContainText(/접기|펼치기|모두 무료/);
});

test('failed artwork offers retry and never exposes an incomplete lobby', async ({ page }) => {
  await page.route('**/assets/human-bases-v1.png', route => route.abort());
  await page.goto('/', {waitUntil:'domcontentloaded'});
  await expect(page.locator('.lobby-loading')).toContainText('화면을 불러오지 못했어요');
  await expect(page.locator('.lobby-shell')).toBeHidden();
  await page.unroute('**/assets/human-bases-v1.png');
  await page.getByRole('button', {name:'다시 연결', exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.lobby-loading')).toHaveCount(0);
});

test('cache-cleared reload never mounts a default male before the saved female profile', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.getByRole('button', {name:'내 아바타 꾸미기', exact:true}).first().click();
  await page.getByRole('button', {name:'여자', exact:true}).click();
  await page.getByRole('button', {name:'저장', exact:true}).click();
  await expect(page.locator('.wardrobe-dialog')).not.toBeVisible();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender','female');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled:true});
  let release!: () => void;
  const held = new Promise<void>(resolve => {release = resolve;});
  let requested!: () => void;
  const seen = new Promise<void>(resolve => {requested = resolve;});
  await page.route('**/api/devices', async route => {
    requested(); await held; await route.continue();
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await seen;
  await expect(page.locator('.lobby-loading')).toBeVisible();
  await expect(page.locator('.hero-avatar')).toHaveCount(0);
  release();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender','female');
  await expect(page.locator('.hero-avatar[data-gender="male"]')).toHaveCount(0);
});
