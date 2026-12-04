import { test, expect } from './fixtures';

async function open(page: import('@playwright/test').Page, kind: string) {
  await page.goto('/');
  await expect(page.locator(`.cabinet-${kind} button`)).toBeEnabled();
  await page.locator(`.cabinet-${kind} button`).click();
  await expect(page.getByRole('button', { name: '게임 시작' })).toBeEnabled();
}

async function reenterFinished(page: import('@playwright/test').Page, kind: string) {
  const old=await page.request.get(`/api/games/${kind}/current?mode=local`).then(r=>r.json());
  expect(old.status).toBe('finished');
  await page.getByRole('dialog',{name:'대국 결과'}).getByRole('button',{name:'게임 로비',exact:true}).click();
  await open(page,kind);
  await expect(page.locator('.match-setup')).toBeVisible();
  await expect(page.getByRole('dialog',{name:'대국 결과'})).not.toBeVisible();
  await page.screenshot({path:`../.local/screens/${kind}-finished-reentry-${page.context().browser()!.browserType().name()}.png`,fullPage:true});
  const saved=await page.request.get(`/api/games/${kind}/matches/${old.id}`).then(r=>r.json());
  expect(saved).toEqual(old);
  await page.getByRole('button',{name:'게임 시작',exact:true}).click();
  await expect(page.locator('.game-board')).toBeVisible();
  const next=await page.request.get(`/api/games/${kind}/current?mode=local`).then(r=>r.json());
  expect(next.id).not.toBe(old.id);expect(next.status).toBe('playing');
}

test('local Gomoku chooses two face skins, resumes and wins a real five', async ({ page }) => {
  await open(page, 'gomoku');
  await expect(page.locator('.piece-options button')).toHaveCount(24);
  await page.getByRole('button', { name: '같은 기기에서 둘이', exact: true }).click();
  await page.getByRole('button', { name: '흑돌 용 여의', exact: true }).click();
  await page.getByRole('button', { name: '백돌 쥐 치즈', exact: true }).click();
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.locator('.game-board')).toBeVisible();
  const sequence = [[7,5],[8,5],[7,6],[8,6],[7,7],[8,7],[7,8],[8,8],[7,9]];
  for (let i = 0; i < sequence.length; i++) {
    const [r,c] = sequence[i];
    await page.getByRole('gridcell', { name: new RegExp(`^${r}행 ${c}열 빈 칸`) }).click();
    const touchConfirm=page.locator('.gomoku-touch-actions').getByRole('button',{name:'착수',exact:true});
    if(await touchConfirm.isVisible())await touchConfirm.click();
    await expect(page.locator('.game-board .piece-stone')).toHaveCount(i+1);
    if (i === 3) {
      await page.reload();
      await expect(page.locator('.cabinet-gomoku button')).toBeEnabled();
      await page.locator('.cabinet-gomoku button').click();
      await expect(page.locator('.game-board .piece-stone')).toHaveCount(4);
    }
  }
  await expect(page.locator('.winning-cell')).toHaveCount(5);
  await expect(page.locator('.board-result')).toContainText('승리');
  await expect(page.getByRole('dialog', { name: '대국 결과' })).toBeVisible();
  await expect(page.locator('.game-board [data-piece-skin=dragon]')).toHaveCount(5);
  await expect(page.locator('.game-board [data-piece-skin=rat]')).toHaveCount(4);
  await page.screenshot({ path: '../.local/screens/gomoku-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/gomoku-mobile.png', fullPage: true });
  await reenterFinished(page,'gomoku');
});

test('Othello legal moves flip faces and the whole local game finishes', async ({ page }) => {
  await open(page, 'reversi');
  await page.getByRole('button', { name: '같은 기기에서 둘이', exact: true }).click();
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.locator('.legal-dot')).toHaveCount(4);
  await page.getByRole('gridcell', { name: /^3행 4열 빈 칸/ }).click();
  await expect(page.locator('.game-board [data-color="1"]')).toHaveCount(4);
  await expect(page.locator('.game-board [data-color="2"]')).toHaveCount(1);
  for (let move = 1; move < 60; move++) {
    if (await page.locator('.board-result').isVisible()) break;
    const before = await page.locator('.game-board .piece-stone').count();
    await page.locator('.board-cell').filter({ has: page.locator('.legal-dot') }).first().click();
    await expect(page.locator('.game-board .piece-stone')).toHaveCount(before + 1);
  }
  await expect(page.locator('.board-result')).toBeVisible();
  await expect(page.getByRole('dialog', { name: '대국 결과' })).toBeVisible();
  await expect(page.locator('.legal-dot')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/reversi-mobile.png', fullPage: true });
  await reenterFinished(page,'reversi');
});

test.describe('Gomoku touch confirmation', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [320, 360, 390]) {
    test(`selects, cancels and confirms a marked point at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      await open(page, 'gomoku');
      await page.getByRole('button', { name: '같은 기기에서 둘이' }).tap();
      await page.getByRole('button', { name: '게임 시작' }).tap();
      const grid = page.getByRole('grid');
      const corner = grid.getByRole('gridcell').nth(0);
      const neighbor = grid.getByRole('gridcell').nth(1);
      const actions = page.locator('.gomoku-touch-actions');
      const confirm = actions.getByRole('button', { name: '착수', exact: true });
      await expect(grid.locator('.legal-dot')).toHaveCount(225);
      await corner.tap();
      await expect(corner).toHaveAttribute('aria-selected', 'true');
      await neighbor.tap();
      await expect(neighbor).toHaveAttribute('aria-selected', 'true');
      await actions.getByRole('button', { name: '취소' }).tap();
      await expect(confirm).toBeDisabled();
      await expect(grid.locator('.piece-stone')).toHaveCount(0);
      await corner.tap();
      await confirm.scrollIntoViewIfNeeded();
      const before = await grid.evaluate(el => el.getBoundingClientRect().top);
      await confirm.tap();
      await expect(corner.locator('.piece-stone')).toHaveCount(1);
      expect(Math.abs(await grid.evaluate(el => el.getBoundingClientRect().top) - before)).toBeLessThan(1);
      await expect(corner.locator('.legal-dot')).toHaveCount(0);
      await expect(corner).toHaveAttribute('aria-disabled', 'true');
      await corner.tap({ force: true });
      await expect(confirm).toBeDisabled();
    });
  }
});

for (const kind of ['gomoku', 'reversi']) test(`${kind} keeps the viewport and board fixed during accepted moves`, async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await open(page, kind);
  await page.getByRole('button', {name:'게임 시작',exact:true}).click();
  const grid = page.locator('.game-board');
  await expect(grid).toBeVisible();
  await grid.evaluate(e => window.scrollTo(0,e.getBoundingClientRect().top+scrollY-80));
  for (let turn=0;turn<3;turn++) {
    let release!: () => void;
    const gate = new Promise<void>(resolve => {release=resolve;});
    const routePattern = `**/api/games/${kind}/matches/*/actions`;
    await page.route(routePattern, async route => { const response = await route.fetch(); await gate; await route.fulfill({response}); });
    const before = await grid.evaluate(e => ({y:scrollY,top:e.getBoundingClientRect().top}));
    const cell = page.locator('.board-cell[aria-disabled="false"]').first();
    await cell.click();
    await expect(grid).toHaveAttribute('aria-busy','true');
    await expect(page.locator('.board-pending')).toHaveCount(0);
    const held = await grid.evaluate(e => ({y:scrollY,top:e.getBoundingClientRect().top}));
    expect(Math.abs(held.y-before.y)).toBeLessThan(1);
    expect(Math.abs(held.top-before.top)).toBeLessThan(1);
    release();
    await expect(grid).toHaveAttribute('aria-busy','false');
    const after = await grid.evaluate(e => ({y:scrollY,top:e.getBoundingClientRect().top}));
    expect(Math.abs(after.y-before.y)).toBeLessThan(1);
    expect(Math.abs(after.top-before.top)).toBeLessThan(1);
    await page.unroute(routePattern);
  }
});

test('human starts black, computer responds, repeat clicks commit one turn', async ({ page }) => {
  await open(page, 'gomoku');
  await expect(page.getByRole('button', { name: '백 · 나중에 두기', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(0);
  await page.getByRole('gridcell', { name: /^8행 9열 빈 칸/ }).dblclick();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(2);
  await expect(page.locator('.turn-banner')).toContainText('흑');
  await expect(page.locator('.game-board [data-color="2"]')).toHaveCount(1);
});
