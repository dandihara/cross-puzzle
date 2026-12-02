import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('../.local/screens');
fs.mkdirSync(out, { recursive: true });
const boards = JSON.parse(fs.readFileSync('../backend/puzzles.json', 'utf8'));
const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8891';

async function todayWords(page: import('@playwright/test').Page) {
  const date = await page.request.get('/api/games/crossword/today').then(r => r.json());
  const ordinal = Math.floor(Date.parse(`${date.date}T00:00:00Z`) / 86400000) + 719163;
  if (process.env.PLAYWRIGHT_CATALOG_START) {
    const offset = (Date.parse(date.date)-Date.parse(process.env.PLAYWRIGHT_CATALOG_START))/86400000;
    const catalog = JSON.parse(fs.readFileSync('../backend/data/puzzle-catalog-v1.json', 'utf8'));
    if (offset >= 0 && offset < catalog.boards.length) return { date: date.date, words: catalog.boards[offset] };
  }
  return { date: date.date, words: boards[ordinal % boards.length] };
}
async function openWord(page: import('@playwright/test').Page, w: { row: number; col: number; number: number; direction: string }) {
  await page.getByRole('button', { name: new RegExp(`^${w.row+1}행 ${w.col+1}열`) }).click();
  if (await page.locator('.crossing-choices').isVisible()) {
    await page.locator('.crossing-choices').getByRole('button', { name: new RegExp(`^${w.number}번 ${w.direction === 'across' ? '가로' : '세로'}`) }).click();
  }
  await expect(page.getByLabel('선택한 낱말의 정답')).toBeVisible();
}

async function start(page: import('@playwright/test').Page) {
  await page.goto('/');
  await expect(page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ })).toBeEnabled();
}
async function play(page: import('@playwright/test').Page) {
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.crossword')).toBeVisible();
  const { words } = await todayWords(page); await openWord(page, words[0]);
}

test('human lobby shows three playable games with no external assets', async ({ page }) => {
  const external: string[] = [];
  page.on('request', r => { if (!r.url().startsWith(base)) external.push(r.url()); });
  await start(page);
  await expect(page.locator('.game-cabinet')).toHaveCount(3);
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender', 'male');
  await page.screenshot({ path: `${out}/lobby-desktop.png`, fullPage: true });
  expect(external).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('wardrobe persists human hair/clothes/frame and preserves puzzle state', async ({ page }) => {
  await start(page); await page.getByRole('button', { name: '내 아바타 꾸미기', exact: true }).first().click();
  await page.getByRole('button', { name: '여자', exact: true }).click();
  await page.getByRole('button', { name: '머리', exact: true }).click();
  await page.getByRole('button', { name: '머리스타일', exact: true }).click();
  await page.getByRole('button', { name: '발랄한 포니테일', exact: true }).click();
  await page.getByRole('button', { name: '상의', exact: true }).click();
  await page.getByRole('button', { name: '살구 반팔', exact: true }).click();
  await page.getByRole('button', { name: '딸기 우유', exact: true }).click();
  await page.getByLabel('내 닉네임').fill('낱말친구');
  await page.getByRole('button', { name: '이 모습으로 놀러 가기!' }).click();
  await page.reload();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-hair', 'pony');
  await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-coral/);
  const { words, date } = await todayWords(page);
  const first = words[0];
  // Reproduce a fast server commit followed by a slow browser response: server polling
  // alone must not make the test capture the previous, still-rendered score.
  await page.route('**/api/games/crossword/progress/*', async route => {
    if (route.request().method() === 'PUT' && route.request().postDataJSON().action === 'submit') {
      const response = await route.fetch();
      await new Promise(resolve => setTimeout(resolve, 300));
      await route.fulfill({ response });
    } else await route.continue();
  });
  await openWord(page, first);
  await page.getByLabel('선택한 낱말의 정답').fill(first.answer);
  await page.getByRole('button', { name: /^정답!/ }).click();
  await expect.poll(async () => page.request.get(`/api/games/crossword/progress/${date}`).then(r => r.json()).then(p => p.solved.length)).toBe(1);
  const saved = await page.request.get(`/api/games/crossword/progress/${date}`).then(r => r.json());
  const before = String(saved.score).padStart(6, '0');
  await expect(page.locator('.score-lcd strong')).toHaveText(before);
  await page.getByRole('button', { name: '내 아바타', exact: true }).click();
  await page.getByRole('button', { name: '소다 반팔', exact: true }).click();
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-sky/);
  await page.getByRole('button', { name: '창 닫기' }).click();
  await expect(page.locator('.score-lcd strong')).toHaveText(before!);
  await page.reload(); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-sky/);
  await expect(page.locator('.score-lcd strong')).toHaveText(before!);
});

test('composing Korean Enter does not submit; server hints count and reconnect works', async ({ page, context }) => {
  await play(page);
  const answer = page.getByLabel('선택한 낱말의 정답');
  await answer.dispatchEvent('compositionstart');
  await answer.fill('가');
  await answer.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  await expect(page.locator('.console-lines')).not.toContainText('[정답]');
  await answer.dispatchEvent('compositionend', { data: '가' });
  await page.getByRole('button', { name: /초성 보기/ }).click();
  await expect(page.getByRole('button', { name: /초성 보기/ })).toContainText('×1');
  await context.setOffline(true);
  await answer.fill('나');
  await expect(page.getByRole('status')).toContainText('저장 확인', { timeout: 18000 });
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: /재연결/ })).toHaveCount(0, { timeout: 18000 });
  await expect(answer).toHaveValue('나');
});

test('390px and reduced motion keep lobby, wardrobe and game within viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${out}/lobby-mobile.png`, fullPage: true });
  await page.getByRole('button', { name: '내 아바타 꾸미기', exact: true }).first().click();
  await page.screenshot({ path: `${out}/wardrobe-mobile.png`, fullPage: true });
  await page.getByRole('button', { name: '옷장 닫기' }).click();
  await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.crossword')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const animation = await page.locator('.companion-bar .human-avatar').evaluate(e => getComputedStyle(e).animationName);
  expect(animation).toBe('none');
  await page.screenshot({ path: `${out}/crossword-mobile.png`, fullPage: true });
  const { words } = await todayWords(page); await openWord(page, words[0]);
  await page.screenshot({ path: `${out}/popup-mobile.png`, fullPage: true });
  const popupRect = await page.locator('.answer-popover').boundingBox();
  expect(popupRect!.x).toBeGreaterThanOrEqual(0);
  expect(popupRect!.x + popupRect!.width).toBeLessThanOrEqual(390);
  expect(await page.locator('.active-clue').evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(18);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.screenshot({ path: `${out}/crossword-desktop.png`, fullPage: true });
});

test('complete an entire puzzle through UI and share no solutions', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await play(page);
  const { words, date } = await todayWords(page);
  for (const w of words) {
    await openWord(page, w);
    const input = page.getByLabel('선택한 낱말의 정답');
    await expect(input).toBeEnabled();
    await input.fill(w.answer);
    await page.getByRole('button', { name: /^정답!/ }).click();
    await expect.poll(async () => page.request.get(`/api/games/crossword/progress/${date}`).then(r => r.json()).then(p => p.solved.includes(w.id))).toBe(true);
  }
  await expect(page.getByText('한 판, 멋지게 해냈어요!')).toBeVisible();
  await page.getByRole('button', { name: '결과 자랑하기' }).click();
  await expect(page.getByRole('button', { name: '복사 완료!' })).toBeVisible();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toContain('낱말한판');
  for (const w of words) expect(shared).not.toContain(w.answer);
  await page.screenshot({ path: `${out}/completion.png`, fullPage: true });
});

test('crossing square asks numbered across/down choices, then opens clue with answer', async ({ page }) => {
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.crossword')).toBeVisible();
  const { words } = await todayWords(page);
  const owners = new Map<number, typeof words>();
  for (const w of words) for (let i=0; i<w.answer.length; i++) {
    const cell = (w.row + (w.direction === 'down' ? i : 0))*9 + w.col + (w.direction === 'across' ? i : 0);
    owners.set(cell, [...owners.get(cell) ?? [], w]);
  }
  const [cell, choices] = [...owners].find(([, ws]) => ws.length === 2)!;
  await page.getByRole('button', { name: new RegExp(`^${Math.floor(cell/9)+1}행 ${cell%9+1}열`) }).click();
  await expect(page.getByText('어느 낱말을 풀까요?')).toBeVisible();
  await expect(page.locator('.crossing-choices button')).toHaveCount(2);
  await expect(page.getByLabel('선택한 낱말의 정답')).toHaveCount(0);
  const w = choices[0];
  await page.locator('.crossing-choices').getByRole('button', { name: new RegExp(`^${w.number}번 ${w.direction === 'across' ? '가로' : '세로'}`) }).click();
  await expect(page.locator('.answer-popover .active-clue')).toHaveText(w.clue);
  await expect(page.getByLabel('선택한 낱말의 정답')).toBeFocused();
  await page.getByLabel('선택한 낱말의 정답').press('Escape');
  await expect(page.locator('.answer-popover')).toHaveCount(0);
});

test('reading text stays large and layout fits narrow phones and tablets', async ({ page }) => {
  await start(page);
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const sizes = await page.locator('.cabinet-info p, .room-profile p, .parade-animals button > span:last-child, .lobby-announcement').evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes.every(size => size >= 14)).toBe(true);
    await expect(page.locator('.portal-strip')).toHaveCount(0);
  }
});

test('popover anchor follows real edge cells including frame padding and gaps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click();
  await expect(page.locator('.crossword')).toBeVisible();
  const ids = await page.locator('.cell').evaluateAll(nodes => nodes.map(n => n.id));
  for (const id of [ids[0], ids[ids.length - 1]]) {
    await page.locator(`#${id}`).click();
    const popup = page.locator('.answer-popover');
    await expect(popup).toBeVisible();
    // Read both rectangles atomically: popup focus can scroll between separate awaits.
    await expect.poll(() => page.evaluate(cellId => {
      const element = document.querySelector('.answer-popover')!;
      const anchor = document.getElementById(cellId)!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const pointer = parseFloat(getComputedStyle(element).getPropertyValue('--pointer-x'));
      const gap = element.classList.contains('popover-above') ? anchor.y-box.bottom : box.y-anchor.bottom;
      return Math.abs(box.x+pointer+7-(anchor.x+anchor.width/2)) < 1 && Math.abs(gap-7) < 1;
    }, id)).toBe(true);
    await page.getByRole('button', { name: '문제 팝업 닫기' }).click();
  }
});

test('reduced motion disables real correct and combo animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play(page);
  const { words } = await todayWords(page);
  for (const w of words.slice(0, 2)) {
    await openWord(page, w);
    await page.getByLabel('선택한 낱말의 정답').fill(w.answer);
    await page.getByRole('button', { name: /^정답!/ }).click();
    await expect(page.locator('.board-success')).toHaveCount(1);
    expect(await page.locator('.board-success').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  }
  await expect(page.locator('.combo-pop')).toBeVisible();
  expect(await page.locator('.combo-pop').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
});
