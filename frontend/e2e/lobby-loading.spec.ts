import { test, expect } from './fixtures';

test('profile-ready lobby works while avatar artwork is pending, then reveals the complete avatar', async ({ page }) => {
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
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.hero-avatar')).toBeHidden();
  await expect(page.locator('.cabinet-crossword button')).toBeEnabled();
  await expect(page.getByRole('button',{name:'그림 다시 불러오기',exact:true})).toBeHidden();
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

test('failed avatar offers local retry without blocking lobby or wardrobe save', async ({ page }) => {
  await page.route('**/assets/human-bases-v1.png', route => route.abort());
  await page.goto('/', {waitUntil:'domcontentloaded'});
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.avatar-stage .optional-artwork')).toHaveAttribute('data-artwork','failed');
  await expect(page.locator('.hero-avatar')).toBeHidden();
  await page.getByRole('button',{name:'내 아바타 꾸미기',exact:true}).first().click();
  await page.getByLabel('내 닉네임').fill('그림없이저장');
  await page.getByRole('button',{name:'저장',exact:true}).click();
  await expect(page.locator('.wardrobe-dialog')).not.toBeVisible();
  await expect(page.locator('.room-profile h3')).toContainText('그림없이저장');
  await expect(page.getByRole('button',{name:'그림 다시 불러오기',exact:true})).toBeVisible();
  await page.unroute('**/assets/human-bases-v1.png');
  await page.getByRole('button', {name:'그림 다시 불러오기', exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.avatar-stage .optional-artwork')).toHaveAttribute('data-artwork','ready');
  await expect(page.locator('.hero-avatar')).toBeVisible();
  await expect(page.getByRole('button',{name:'그림 다시 불러오기',exact:true})).toBeHidden();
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


test('optional icons and fonts cannot block game entry', async ({ page }) => {
  await page.route(/\/assets\/playpop-(icons|props|buttons|logo|rules)[^/]*\.(png|webp)$/, route => route.abort());
  await page.route('**/fonts/**', route => route.abort());
  await page.goto('/', {waitUntil:'domcontentloaded'});
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.locator('.cabinet-crossword button').click();
  await expect(page.locator('.stage-map')).toBeVisible();
});

test('failed game chunk offers recovery and can return to the usable lobby', async ({ page }) => {
  await page.route('**/assets/CrosswordStages-*.js', route => route.abort());
  await page.goto('/');
  await page.locator('.cabinet-crossword button').click();
  await expect(page.getByRole('heading',{name:'게임을 불러오지 못했어요'})).toBeVisible();
  await expect(page.getByRole('button',{name:'다시 시도',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'다시 시도',exact:true}).click();
  await expect(page.getByRole('heading',{name:'게임을 불러오지 못했어요'})).toBeVisible();
  await page.getByRole('button',{name:'게임 로비',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.locator('.cabinet-crossword button').click();
  await expect(page.getByRole('heading',{name:'게임을 불러오지 못했어요'})).toBeVisible();
  await page.unroute('**/assets/CrosswordStages-*.js');
  await page.getByRole('button',{name:'새로고침',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.locator('.cabinet-crossword button').click();
  await expect(page.locator('.stage-map')).toBeVisible();
});


test('a stalled avatar times out locally while game controls stay usable',async({page})=>{
  let release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);
  await page.route('**/assets/human-bases-v1.png',async route=>{await held;await route.continue();});
  try{
    await page.goto('/',{waitUntil:'domcontentloaded'});
    await expect(page.locator('.lobby-shell')).toBeVisible();
    await expect(page.locator('.cabinet-crossword button')).toBeEnabled();
    await expect(page.locator('.avatar-stage .optional-artwork')).toHaveAttribute('data-artwork','failed',{timeout:9000});
    await expect(page.locator('.cabinet-crossword button')).toBeEnabled();
    await page.screenshot({path:'../.local/art-specialist/lobby-degraded.png',fullPage:true});
  }finally{release();}
  await expect(page.locator('.hero-avatar')).toBeVisible();
});
