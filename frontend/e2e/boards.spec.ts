import { test, expect } from '@playwright/test';

async function open(page: import('@playwright/test').Page, kind: string) {
  await page.goto('/');
  await expect(page.locator(`.cabinet-${kind} button`)).toBeEnabled();
  await page.locator(`.cabinet-${kind} button`).click();
  await expect(page.getByRole('button', { name: '이 말로 시작!' })).toBeEnabled();
}

test('local Gomoku chooses two face skins, resumes and wins a real five', async ({ page }) => {
  await open(page, 'gomoku');
  await expect(page.locator('.piece-options button')).toHaveCount(24);
  await page.getByRole('button', { name: '친구랑 둘이', exact: true }).click();
  await page.getByRole('button', { name: '흑돌 용 여의', exact: true }).click();
  await page.getByRole('button', { name: '백돌 쥐 치즈', exact: true }).click();
  await page.getByRole('button', { name: '이 말로 시작!' }).click();
  await expect(page.locator('.game-board')).toBeVisible();
  const sequence = [[7,5],[8,5],[7,6],[8,6],[7,7],[8,7],[7,8],[8,8],[7,9]];
  for (let i = 0; i < sequence.length; i++) {
    const [r,c] = sequence[i];
    await page.getByRole('gridcell', { name: new RegExp(`^${r}행 ${c}열 빈 칸`) }).click();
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
  await expect(page.locator('.game-board [data-piece-skin=dragon]')).toHaveCount(5);
  await expect(page.locator('.game-board [data-piece-skin=rat]')).toHaveCount(4);
  await page.screenshot({ path: '../.local/screens/gomoku-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/gomoku-mobile.png', fullPage: true });
});

test('Othello legal moves flip faces and the whole local game finishes', async ({ page }) => {
  await open(page, 'reversi');
  await page.getByRole('button', { name: '친구랑 둘이', exact: true }).click();
  await page.getByRole('button', { name: '이 말로 시작!' }).click();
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
  await expect(page.locator('.legal-dot')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/reversi-mobile.png', fullPage: true });
});

test('human starts black, computer responds, repeat clicks commit one turn', async ({ page }) => {
  await open(page, 'gomoku');
  await expect(page.getByRole('button', { name: '백 · 나중에 두기', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '이 말로 시작!' }).click();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(0);
  await page.getByRole('gridcell', { name: /^8행 9열 빈 칸/ }).dblclick();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(2);
  await expect(page.locator('.turn-banner')).toContainText('흑');
  await expect(page.locator('.game-board [data-color="2"]')).toHaveCount(1);
});
