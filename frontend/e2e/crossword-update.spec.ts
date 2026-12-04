import { test, expect } from './fixtures';
import fs from 'node:fs';

const catalog = JSON.parse(fs.readFileSync('../backend/data/stage-catalog-v2.json', 'utf8'));
async function play(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.cabinet-crossword button').click();
  await expect(page.locator('.stage-card')).toHaveCount(60);
  await page.getByRole('button', { name: '스테이지 1', exact: true }).click();
  await expect(page.locator('.crossword')).toBeVisible();
}

test('Korean-only answers, uncluttered clues and joined stage header work on desktop and mobile', async ({ page }) => {
  await play(page);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const gap = await page.evaluate(() => document.querySelector('.game-window')!.getBoundingClientRect().top
      - document.querySelector('.game-tabs')!.getBoundingClientRect().bottom);
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(page.getByRole('heading', { name: '낱말판', exact: true })).toHaveCount(0);
  await expect(page.locator('.tip-box,.reward-note,.board-caption')).toHaveCount(0);
  await expect(page.locator('.clue-list')).not.toContainText(/\d+글자/);
  const word = catalog.stages[0].words[0];
  await page.locator('.clue-list .clue').filter({ hasText: word.clue }).click();
  const input = page.getByLabel('선택한 낱말의 정답');
  await input.pressSequentially('abcXYZ123');
  await expect(input).toHaveValue('');
  await input.evaluate((node, answer) => {
    node.value = `a${answer}1!`;
    node.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  }, word.answer);
  await expect(input).toHaveValue(word.answer);
  await input.fill('');
  await input.dispatchEvent('compositionstart');
  await input.fill('ㄱ');
  await expect(input).toHaveValue('ㄱ');
  await input.fill(word.answer.normalize('NFD'));
  await input.dispatchEvent('compositionend');
  await expect(input).toHaveValue(word.answer);
  await input.press('Enter');
  await expect(page.locator('.answer-popover')).toHaveCount(0);
});

test('hint stock survives a clear, the next stage and reload', async ({ page }) => {
  await play(page);
  const words = catalog.stages[0].words;
  const first = words[0];
  await page.locator('.clue-list .clue').filter({ hasText: first.clue }).click();
  await page.getByRole('button', { name: /초성 보기/ }).click();
  await expect(page.getByRole('button', { name: /초성 보기/ })).toContainText('×1');
  for (const word of words) {
    await page.getByRole('tab', { name: word.direction === 'across' ? '가로' : '세로', exact: true }).click();
    await page.locator('.clue-list .clue').filter({ hasText: word.clue }).click();
    await page.getByLabel('선택한 낱말의 정답').fill(word.answer);
    await page.getByLabel('선택한 낱말의 정답').press('Enter');
    await expect(page.locator('.answer-popover')).toHaveCount(0);
  }
  const ended=await page.locator('.arcade').getAttribute('data-attempt');
  const saved=await page.request.get('/api/games/crossword/attempts/'+ended).then(r=>r.json());
  expect(saved.progress.completed).toBe(true);
  await page.reload();await page.locator('.cabinet-crossword button').click();
  await expect(page.locator('.stage-grid')).toBeVisible();
  await page.screenshot({path:`../.local/screens/crossword-finished-reentry-${page.context().browser()!.browserType().name()}.png`,fullPage:true});
  await expect(page.getByRole('dialog',{name:'스테이지 클리어'})).not.toBeVisible();
  expect(await page.request.get('/api/games/crossword/attempts/'+ended).then(r=>r.json())).toEqual(saved);
  await page.getByRole('button',{name:'스테이지 2',exact:true}).click();
  await expect(page.locator('.arcade')).toHaveAttribute('data-stage', '2');
  await expect(page.getByRole('button', { name: /초성 보기/ })).toContainText('×1');
  await page.reload();
  await page.locator('.cabinet-crossword button').click();
  await expect(page.locator('.arcade')).toHaveAttribute('data-stage', '2');
  await expect(page.getByRole('button', { name: /초성 보기/ })).toContainText('×1');
});
