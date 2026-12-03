import { test, expect } from './fixtures';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('../.local/screens');
fs.mkdirSync(out, { recursive: true });
const catalog = JSON.parse(fs.readFileSync('../backend/data/stage-catalog-v1.json', 'utf8'));
const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8891';
async function enterStage(page: import('@playwright/test').Page) {
  await expect(page.locator('.stage-card, .arcade')).not.toHaveCount(0);
  if (await page.locator('.stage-grid').isVisible()) await page.getByRole('button', { name: '스테이지 1', exact: true }).click();
  await expect(page.locator('.arcade')).toBeVisible();
}
async function todayWords(page: import('@playwright/test').Page) {
  const date = await page.locator('.arcade').getAttribute('data-attempt');
  const stage = Number(await page.locator('.arcade').getAttribute('data-stage'));
  return { date, words: catalog.stages[stage-1].words };
}
async function getProgress(page: import('@playwright/test').Page, id: string | null) {
  return page.request.get(`/api/games/crossword/attempts/${id}`).then(r => r.json()).then(r => r.progress);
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
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ })).toBeEnabled();
}
async function play(page: import('@playwright/test').Page) {
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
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

test('wrong guesses disappear from the input and board, including after reload', async ({page}) => {
  await play(page);
  const {words,date} = await todayWords(page);
  const input = page.getByLabel('선택한 낱말의 정답');
  await input.fill('힣'.repeat(words[0].answer.length));
  await page.getByRole('button',{name:'정답!',exact:true}).click();
  await expect(input).toHaveValue('');
  await expect(page.locator('.crossword')).not.toContainText('힣');
  expect((await getProgress(page,date)).drafts).not.toHaveProperty(words[0].id);
  await page.reload(); await page.locator('.cabinet-crossword button').click(); await enterStage(page);
  await openWord(page,words[0]); await expect(page.getByLabel('선택한 낱말의 정답')).toHaveValue('');
});

test('Enter submits once even while the answer draft is saving', async ({ page }) => {
  const initialRequests: string[] = [];
  page.on('request', request => initialRequests.push(`${request.method()} ${new URL(request.url()).pathname}`));
  await play(page);
  const { words, date } = await todayWords(page);
  expect(initialRequests.filter(r => r === 'POST /api/devices')).toHaveLength(2); // Lobby and stage map.
  expect(initialRequests).not.toContain(`GET /api/games/crossword/attempts/${date}`);
  const input = page.getByLabel('선택한 낱말의 정답');
  let releaseDraft!: () => void;
  const draftHeld = new Promise<void>(resolve => { releaseDraft = resolve; });
  let markDraftStarted!: () => void;
  const draftStarted = new Promise<void>(resolve => { markDraftStarted = resolve; });
  let submits = 0;
  await page.route('**/api/games/crossword/attempts/*', async route => {
    if (route.request().method() === 'PUT') {
      const { action } = route.request().postDataJSON();
      if (action === 'draft') {
        markDraftStarted();
        await draftHeld;
      }
      if (action === 'submit') submits++;
    }
    await route.continue();
  });

  await input.press('Enter');
  await expect(page.getByRole('status')).toContainText('음절을 모두 입력해 주세요');
  expect(submits).toBe(0);
  await input.fill(words[0].answer);
  await draftStarted;
  try {
    await input.press('Enter');
    await input.press('Enter');
    expect(submits).toBe(0);
  } finally {
    releaseDraft();
  }

  await expect(input).toHaveCount(0, { timeout: 5000 });
  expect((await getProgress(page, date)).solved).toEqual([words[0].id]);
  expect(submits).toBe(1);
});

test.describe('touch answer form', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('a wrong answer clears and a correct answer submits through the same form', async ({ page }) => {
    await play(page);
    const { words, date } = await todayWords(page);
    const input = page.getByLabel('선택한 낱말의 정답');
    const submit = page.getByRole('button', { name: '정답!', exact: true });
    await input.fill('힣'.repeat(words[0].answer.length));
    await submit.tap();
    await expect(input).toHaveValue('');
    await input.fill(words[0].answer);
    await submit.tap();
    await expect(input).toHaveCount(0);
    expect((await getProgress(page, date)).solved).toEqual([words[0].id]);
  });

  test('answer panel follows the reduced visual viewport and returns to its cell', async ({ page }) => {
    await play(page);
    const popup = page.locator('.answer-popover');
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { configurable: true, value: 410 });
      viewport.dispatchEvent(new Event('resize'));
    });
    await expect(popup).toHaveAttribute('data-keyboard', '');
    await expect.poll(async () => (await popup.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    const submit = await popup.getByRole('button', { name: '정답!' }).boundingBox();
    expect(submit!.y + submit!.height).toBeLessThanOrEqual(410);
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Reflect.deleteProperty(viewport, 'height');
      viewport.dispatchEvent(new Event('resize'));
    });
    await expect(popup).not.toHaveAttribute('data-keyboard', '');
  });
});

test('rate-limited answer waits for Retry-After and uses the original request ID', async ({ page }) => {
  await play(page);
  const { words } = await todayWords(page);
  const submitted: string[] = [];
  await page.route('**/api/games/crossword/attempts/*', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      if (body.action === 'submit') {
        submitted.push(body.request_id);
        if (submitted.length === 1) {
          await route.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: { detail: '잠시 뒤 다시 시도해 주세요.' } });
          return;
        }
      }
    }
    await route.continue();
  });
  const input = page.getByLabel('선택한 낱말의 정답');
  await input.fill(words[0].answer);
  await input.press('Enter');
  const retry = page.getByRole('button', { name: '재연결', exact: true });
  await expect(retry).toBeDisabled();
  await expect(retry).toBeEnabled({ timeout: 5000 });
  expect(submitted).toHaveLength(1);
  await retry.click();
  await expect(input).toHaveCount(0);
  expect(submitted).toEqual([submitted[0], submitted[0]]);
});

test('confirmation Enter during composition is ignored and a post-composition Enter submits', async ({ page }) => {
  await play(page);
  const { words } = await todayWords(page);
  const input = page.getByLabel('선택한 낱말의 정답');
  let formSubmits = 0;
  await page.exposeFunction('countAnswerSubmit', () => { formSubmits++; });
  await input.evaluate(el => el.closest('form')!.addEventListener('submit', () => {
    void (window as unknown as { countAnswerSubmit: () => Promise<void> }).countAnswerSubmit();
  }));
  // Simulated composition boundaries cover event ordering. Native OS IME is a separate check.
  await input.dispatchEvent('compositionstart');
  await input.fill(words[0].answer);
  await input.press('Enter');
  expect(formSubmits).toBe(0);
  await input.dispatchEvent('compositionend', { data: words[0].answer });
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  expect(formSubmits).toBe(1);
});

test('answer retry after an uncertain response keeps the original request and score', async ({ page }) => {
  await play(page);
  const { words, date } = await todayWords(page);
  const submissions: string[] = [];
  await page.route('**/api/games/crossword/attempts/*', async route => {
    if (route.request().method() !== 'PUT' || route.request().postDataJSON().action !== 'submit') return route.continue();
    submissions.push(route.request().postDataJSON().request_id);
    if (submissions.length > 1) return route.continue();
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.fulfill({ status: 503, json: { detail: '저장 확인 지연' } });
  });
  const input = page.getByLabel('선택한 낱말의 정답');
  await input.fill(words[0].answer);
  await input.press('Enter');
  const reconnect = page.getByRole('button', { name: '재연결', exact: true });
  await expect(reconnect).toBeVisible();
  const committed = await getProgress(page, date);
  expect(committed.solved).toEqual([words[0].id]);
  await reconnect.click();
  await expect(reconnect).toHaveCount(0);
  const replayed = await getProgress(page, date);
  expect(replayed.revision).toBe(committed.revision);
  expect(replayed.score).toBe(committed.score);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
});

test('stage clear unlocks the next challenge with a fresh five-minute countdown', async ({page}) => {
  await play(page);
  const {words} = await todayWords(page);
  for(const word of words){
    await openWord(page,word);await page.getByLabel('선택한 낱말의 정답').fill(word.answer);
    await page.getByRole('button',{name:'정답!',exact:true}).click();
    await expect(page.locator('.score-lcd strong')).not.toHaveText('000000');
    await expect(page.locator('.crossword')).not.toHaveAttribute('aria-busy','true');
    await expect(page.locator('.cell.solved')).not.toHaveCount(0);
    await expect(page.locator('.answer-popover')).toHaveCount(0);
  }
  await expect(page.getByText('스테이지 1 클리어!')).toBeVisible();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1100 });
    const boxes = await page.locator('.completion-actions button').evaluateAll(nodes => nodes.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }));
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].height).toBeGreaterThanOrEqual(48);
      for (const other of boxes.slice(i+1)) {
        const a = boxes[i];
        expect(other.x >= a.x+a.width+11 || a.x >= other.x+other.width+11 || other.y >= a.y+a.height+11 || a.y >= other.y+other.height+11).toBe(true);
      }
    }
    await page.screenshot({path: `${out}/result-spacing-${width}.png`, fullPage:true});
  }
  await page.getByRole('button',{name:'다음 스테이지',exact:true}).click();
  await expect(page.locator('.arcade')).toHaveAttribute('data-stage','2');
  await expect(page.locator('.lcd').first().locator('strong')).toHaveText(/05:00|04:59/);
  await expect(page.locator('.arcade')).not.toContainText(/XP|계급|출석/);
});

test('last second opens a timeout popup and stops answer entry', async ({page}) => {
  await page.route('**/api/games/crossword/stages/1/attempts', async route => {
    const response = await route.fetch();
    const row = await response.json();
    row.progress.elapsed_seconds = 299;
    row.progress.remaining_seconds = 1;
    await route.fulfill({ response, json: row });
  });
  await page.route('**/api/games/crossword/attempts/*', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const row = await response.json();
    row.progress.elapsed_seconds = 300;
    row.progress.remaining_seconds = 0;
    row.progress.timed_out = true;
    await route.fulfill({ response, json: row });
  });
  await start(page); await page.locator('.cabinet-crossword button').click(); await enterStage(page);
  await expect(page.getByRole('heading',{name:'시간이 끝났어요',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'다시 도전',exact:true})).toBeVisible();
  await expect(page.locator('.lcd').first().locator('strong')).toHaveText('00:00');
  await page.getByRole('button',{name:'창 닫기',exact:true}).click();
  await page.locator('.cell').first().click();
  await expect(page.getByLabel('선택한 낱말의 정답')).toHaveCount(0);
});

test('wardrobe persists human hair/clothes and preserves puzzle state', async ({ page }) => {
  await start(page); await page.getByRole('button', { name: '코디샵', exact: true }).first().click();
  await page.getByRole('button', { name: '여자', exact: true }).click();
  await page.getByRole('button', { name: '머리', exact: true }).click();
  await page.getByRole('button', { name: '머리스타일', exact: true }).click();
  await page.getByRole('button', { name: '발랄한 포니테일', exact: true }).click();
  await page.getByRole('button', { name: '상의', exact: true }).click();
  await page.getByRole('button', { name: '살구 반팔', exact: true }).click();
  await expect(page.locator('.frame-choices')).toHaveCount(0);
  await page.getByLabel('내 닉네임').fill('낱말친구');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.locator('.wardrobe-dialog')).not.toBeVisible();
  await page.reload();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-hair', 'pony');
  await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-coral/);
  const { words, date } = await todayWords(page);
  const first = words[0];
  // Reproduce a fast server commit followed by a slow browser response: server polling
  // alone must not make the test capture the previous, still-rendered score.
  await page.route('**/api/games/crossword/attempts/*', async route => {
    if (route.request().method() === 'PUT' && route.request().postDataJSON().action === 'submit') {
      const response = await route.fetch();
      await new Promise(resolve => setTimeout(resolve, 300));
      await route.fulfill({ response });
    } else await route.continue();
  });
  await openWord(page, first);
  await page.getByLabel('선택한 낱말의 정답').fill(first.answer);
  await page.getByRole('button', { name: /^정답!/ }).click();
  await expect.poll(async () => getProgress(page, date).then(p => p.solved.length)).toBe(1);
  const saved = await getProgress(page, date);
  const before = String(saved.score).padStart(6, '0');
  await expect(page.locator('.score-lcd strong')).toHaveText(before);
  await page.getByRole('button', { name: '⚙ 내 정보', exact: true }).click();
  await page.getByRole('button', { name: '소다 반팔', exact: true }).click();
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-sky/);
  await page.getByRole('button', { name: '창 닫기' }).click();
  await expect(page.locator('.score-lcd strong')).toHaveText(before!);
  await page.reload(); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
  await expect(page.locator('.arcade')).toHaveClass(/human-theme-sky/);
  await expect(page.locator('.score-lcd strong')).toHaveText(before!);
});

test('composing Korean Enter does not submit; server hints count and reconnect works', async ({ page, context }) => {
  await play(page);
  const answer = page.getByLabel('선택한 낱말의 정답');
  await answer.dispatchEvent('compositionstart');
  await answer.fill('가');
  await answer.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  const { date } = await todayWords(page);
  expect((await getProgress(page, date)).solved).toEqual([]);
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
  await expect(page.locator('.hub-brand img[alt="플레이팝"]')).toBeVisible();
  await page.screenshot({ path: `${out}/lobby-mobile.png`, fullPage: true });
  await page.getByRole('button', { name: '코디샵', exact: true }).first().click();
  await page.screenshot({ path: `${out}/wardrobe-mobile.png`, fullPage: true });
  await page.getByRole('button', { name: '옷장 닫기' }).click();
  await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
  await expect(page.locator('.crossword')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const animation = await page.locator('.player-card .human-avatar').evaluate(e => getComputedStyle(e).animationName);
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
    await expect.poll(async () => getProgress(page, date).then(p => p.solved.includes(w.id))).toBe(true);
  }
  await expect(page.getByText('스테이지 1 클리어!')).toBeVisible();
  await page.getByRole('button', { name: '결과 공유' }).click();
  await expect(page.getByRole('button', { name: '복사 완료!' })).toBeVisible();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toContain('플레이팝');
  for (const w of words) expect(shared).not.toContain(w.answer);
  await page.screenshot({ path: `${out}/completion.png`, fullPage: true });
});

test('crossing square asks numbered across/down choices, then opens clue with answer', async ({ page }) => {
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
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
  await page.getByRole('button', { name: new RegExp(`^${Math.floor(cell/9)+1}행 ${cell%9+1}열`) }).click();
  await page.locator('.crossing-choices').getByRole('button', { name: new RegExp(`^${w.number}번 ${w.direction === 'across' ? '가로' : '세로'}`) }).click();
  await page.getByLabel('선택한 낱말의 정답').fill(w.answer);
  await page.getByLabel('선택한 낱말의 정답').press('Enter');
  await expect(page.locator('.answer-popover')).toHaveCount(0);
  const solvedClue = page.locator('.clue.done-clue').filter({ hasText: w.clue });
  await page.getByRole('tab', { name: w.direction === 'across' ? '가로' : '세로', exact: true }).click();
  await expect(solvedClue.locator('b')).toContainText('✓');
  const remaining = choices[1];
  await page.getByRole('button', { name: new RegExp(`^${Math.floor(cell/9)+1}행 ${cell%9+1}열`) }).click();
  await expect(page.locator('.crossing-choices')).toHaveCount(0);
  await expect(page.locator('.answer-popover .active-clue')).toHaveText(remaining.clue);
  await page.getByLabel('선택한 낱말의 정답').press('Escape');
  await page.reload();
  await page.locator('.cabinet-crossword button').click();
  await enterStage(page);
  await page.getByRole('tab', { name: w.direction === 'across' ? '가로' : '세로', exact: true }).click();
  await expect(page.locator('.clue.done-clue').filter({ hasText: w.clue }).locator('b')).toContainText('✓');
  await page.getByRole('button', { name: new RegExp(`^${Math.floor(cell/9)+1}행 ${cell%9+1}열`) }).click();
  await expect(page.locator('.crossing-choices')).toHaveCount(0);
  await expect(page.locator('.answer-popover .active-clue')).toHaveText(remaining.clue);
});

test('reading text stays large and layout fits narrow phones and tablets', async ({ page }) => {
  await start(page);
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const sizes = await page.locator('.cabinet-info h3, .room-profile h3, .mode-filters button').evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes.every(size => size >= 14)).toBe(true);
    await expect(page.locator('.portal-strip')).toHaveCount(0);
  }
});

test('popover anchor follows real edge cells including frame padding and gaps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page); await page.locator('.cabinet-crossword').getByRole('button', { name: /지금 한판!/ }).click(); await enterStage(page);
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
    await expect(page.locator('.answer-popover')).toHaveCount(0);
    await expect(page.locator('.board-success')).toHaveCount(1);
    expect(await page.locator('.board-success').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  }
  await expect(page.locator('.combo-pop')).toBeVisible();
  expect(await page.locator('.combo-pop').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
});
