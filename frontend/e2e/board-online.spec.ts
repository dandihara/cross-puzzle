import type { Browser, Page } from '@playwright/test';
// Plain test (no auto-onboarded page): each test creates only the accounts it needs, which keeps
// the run under the per-IP device-creation limit when combined with boards.spec.ts.
import { test, expect as baseExpect } from '@playwright/test';

// Polling backs off to 5 s; a remote response also needs its network round trip.
const expect = baseExpect.configure({ timeout: 15000 });

const SHOTS = '../.local/board-versus-team/screens';

/** A separate browser context = separate cookies = a separate account. */
async function player(browser: Browser, baseURL: string, nickname: string, gender: 'male' | 'female') {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 1000 },
    storageState: process.env.PLAYWRIGHT_STORAGE_STATE });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  const page = await context.newPage();
  const headers = { Origin: baseURL };
  expect((await page.request.post('/api/devices', { headers, data: {} })).status()).toBe(200);
  expect((await page.request.post('/api/me/onboarding', { headers, data: { gender, nickname } })).status()).toBe(200);
  return { context, page };
}

async function openOnline(page: Page, kind: 'gomoku' | 'reversi') {
  await page.goto('/');
  await expect(page.locator(`.cabinet-${kind} button`)).toBeEnabled();
  await page.locator(`.cabinet-${kind} button`).click();
  await page.getByRole('button', { name: '온라인 대전', exact: true }).click();
  await expect(page.getByRole('button', { name: '방 만들기' })).toBeEnabled();
}

async function createRoom(page: Page, skin: string) {
  await page.getByRole('button', { name: skin, exact: true }).click();
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByRole('heading', { name: '대기실' })).toBeVisible();
  return (await page.locator('[data-room-code]').getAttribute('data-room-code'))!;
}

async function joinRoom(page: Page, code: string, skin: string) {
  await page.getByRole('button', { name: skin, exact: true }).click();
  await page.getByLabel('초대 코드').fill(code.toLowerCase());
  await expect(page.getByLabel('초대 코드')).toHaveValue(code);
  await page.getByRole('button', { name: '코드로 참가' }).click();
  await expect(page.getByRole('heading', { name: '대기실' })).toBeVisible();
}

async function readyBoth(host: Page, guest: Page, guestName: string) {
  await expect(host.locator('.room-seat').nth(1)).toContainText(guestName);   // arrives by polling
  await host.getByRole('button', { name: '준비', exact: true }).click();
  await expect(guest.locator('.room-seat').nth(0)).toContainText('준비');
  await guest.getByRole('button', { name: '준비', exact: true }).click();
  await expect(host.locator('.game-board')).toBeVisible();
  await expect(guest.locator('.game-board')).toBeVisible();
}

const cell = (page: Page, r: number, c: number) => page.getByRole('gridcell', { name: new RegExp(`^${r}행 ${c}열 `) });
const stones = (page: Page) => page.locator('.game-board .piece-stone');

test('two accounts play online Gomoku by invite code, restore, rematch with swapped colors, leave = resign', async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  const a = await player(browser, baseURL!, '방장님', 'male');
  const b = await player(browser, baseURL!, '손님친구', 'female');
  const host = a.page, guest = b.page;
  await openOnline(host, 'gomoku');
  await openOnline(guest, 'gomoku');
  const code = await createRoom(host, '내 말 용 여의');
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await host.getByRole('button', { name: '코드 복사' }).click();
  await expect(host.getByRole('status').filter({ hasText: '코드를 복사했어요.' })).toBeVisible();
  await joinRoom(guest, code, '내 말 쥐 치즈');
  await expect(guest.locator('.room-seat').nth(0)).toContainText('방장님');
  await expect(host.locator('.room-seat').nth(1)).toContainText('접속 중');
  await host.screenshot({ path: `${SHOTS}/online-waiting-desktop.png`, fullPage: true });
  await readyBoth(host, guest, '손님친구');

  // Host is black in the first game; the guest's board is locked on the host's turn.
  await expect(host.locator('.turn-banner')).toHaveText('내 차례 · 흑');
  await expect(guest.locator('.turn-banner')).toContainText('상대 차례');
  await expect(guest.locator('.board-cell[aria-disabled="false"]')).toHaveCount(0);
  await expect(host.locator('.turn-timer')).toContainText('내 시간');

  // Double click commits exactly one move.
  await cell(host, 8, 5).dblclick();
  await expect(stones(host)).toHaveCount(1);
  await expect(stones(guest)).toHaveCount(1);          // via polling
  await expect(guest.locator('.turn-banner')).toHaveText('내 차례 · 백');
  await expect(stones(host)).toHaveCount(1);

  const moves: [Page, number, number][] = [[guest, 9, 5], [host, 8, 6], [guest, 9, 6], [host, 8, 7], [guest, 9, 7], [host, 8, 8], [guest, 9, 8]];
  let count = 1;
  for (const [page, r, c] of moves) {
    const other = page === host ? guest : host;
    await expect(page.locator('.turn-banner')).toContainText('내 차례');
    await cell(page, r, c).click();
    count += 1;
    await expect(stones(page)).toHaveCount(count);
    await expect(stones(other)).toHaveCount(count);
    if (count === 4) {
      // Refresh mid-game: the room and board come back from rooms/current.
      await guest.reload();
      await expect(guest.locator('.cabinet-gomoku button')).toBeEnabled();
      await guest.locator('.cabinet-gomoku button').click();
      await expect(stones(guest)).toHaveCount(4);
      await expect(guest.locator('.my-color')).toContainText('백');
    }
  }
  await host.screenshot({ path: `${SHOTS}/online-playing-desktop.png`, fullPage: true });
  // Phones and a short landscape phone: no horizontal overflow, the matchup line is above the board.
  for (const [w, h] of [[320, 640], [360, 740], [390, 844], [568, 320], [1440, 1000]]) {
    await guest.setViewportSize({ width: w, height: h });
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (w < 760) await expect(guest.locator('.versus-line')).toContainText('백 · 나');
    await guest.locator('.game-board').scrollIntoViewIfNeeded();
    await guest.screenshot({ path: `${SHOTS}/online-playing-${w}x${h}.png` });
  }
  await guest.locator('.game-board').screenshot({ path: `${SHOTS}/gomoku-grid-1440.png` });
  await guest.setViewportSize({ width: 1280, height: 1000 });
  await expect(guest.locator('.board-intro')).toHaveCount(0);
  await cell(host, 8, 9).click();
  for (const page of [host, guest]) {
    await expect(page.getByRole('dialog', { name: '대국 결과' })).toBeVisible();
    await expect(page.locator('.result-detail')).toHaveText('다섯 줄 완성');
    await expect(page.locator('.turn-banner')).toHaveText('흑 · 방장님 승리 · 다섯 줄 완성');
    await expect(page.locator('.winning-cell')).toHaveCount(5);
  }
  await expect(host.locator('.board-result h2')).toHaveText('승리!');
  await expect(guest.locator('.board-result h2')).toHaveText('패배');
  await expect(guest.locator('.board-result .result-trophy')).toHaveCount(0);
  await expect(host.locator('.board-result .result-trophy')).toHaveCount(1);
  await guest.screenshot({ path: `${SHOTS}/online-result-desktop.png`, fullPage: true });

  // Rematch needs both; colors swap.
  await host.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '재대결' }).click();
  await expect(host.getByRole('dialog', { name: '대국 결과' })).toContainText('상대 응답 대기');
  await expect(guest.getByRole('dialog', { name: '대국 결과' })).toContainText('상대가 재대결을 원해요.');
  await guest.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '재대결' }).click();
  await expect(guest.locator('.turn-banner')).toHaveText('내 차례 · 흑');
  await expect(host.locator('.turn-banner')).toContainText('상대 차례');
  await expect(host.locator('.my-color')).toContainText('백');
  await expect(stones(host)).toHaveCount(0);
  await expect(host.getByRole('dialog', { name: '대국 결과' })).toBeHidden();

  // Leaving during play asks first and counts as resignation.
  await guest.locator('.match-sidebar').getByRole('button', { name: '나가기', exact: true }).click();
  const leaveDialog = guest.getByRole('dialog', { name: '나가면 기권으로 처리돼요.' });
  await expect(leaveDialog.getByRole('button', { name: '계속 두기' })).toBeFocused();
  await guest.screenshot({ path: `${SHOTS}/online-leave-confirm.png` });
  await leaveDialog.getByRole('button', { name: '나가기 확정' }).click();
  await expect(guest.getByRole('button', { name: '방 만들기' })).toBeVisible();
  await expect(guest.getByRole('status').filter({ hasText: '기권하고 방에서 나왔어요.' })).toBeVisible();
  await expect(host.getByRole('dialog', { name: '대국 결과' })).toBeVisible();
  await expect(host.locator('.result-detail')).toHaveText('상대 기권');
  await expect(host.locator('.turn-banner')).toHaveText('백 · 방장님 승리 · 손님친구 기권');
  await expect(host.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '재대결' })).toHaveCount(0);
  await expect(host.getByRole('dialog', { name: '대국 결과' })).toContainText('상대가 나갔어요.');
  await host.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '나가기' }).click();
  await expect(host.getByRole('button', { name: '방 만들기' })).toBeVisible();
  await a.context.close(); await b.context.close();
});

test('invite link prefills the code; wrong codes explain; host leaving closes the waiting room (Othello)', async ({ browser, baseURL }) => {
  const a = await player(browser, baseURL!, '오델로방장', 'female');
  const b = await player(browser, baseURL!, '링크손님', 'male');
  const host = a.page, guest = b.page;
  await openOnline(host, 'reversi');
  const code = await createRoom(host, '내 말 호랑이 범이');
  const inviteBox = (await host.locator('.room-code-box').boundingBox())!;
  expect(inviteBox.width).toBeLessThan(560);
  expect(inviteBox.height).toBeLessThan(85);
  await host.getByRole('button', { name: '링크 복사' }).click();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${baseURL}/?game=reversi&room=${code}`);

  await openOnline(guest, 'reversi');
  await guest.getByLabel('초대 코드').fill('ZZZZZZ');
  await guest.getByRole('button', { name: '코드로 참가' }).click();
  await expect(guest.locator('.online-join .field-error')).toHaveText('방 코드를 찾을 수 없어요.');
  await expect(guest.getByLabel('초대 코드')).toHaveAttribute('aria-invalid', 'true');
  await guest.setViewportSize({ width: 390, height: 844 });
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await guest.screenshot({ path: `${SHOTS}/online-lobby-390.png`, fullPage: true });
  await guest.setViewportSize({ width: 1280, height: 1000 });

  await guest.goto(link);
  await expect(guest.getByLabel('초대 코드')).toHaveValue(code);
  expect(new URL(guest.url()).search).toBe('');
  await guest.getByRole('button', { name: '코드로 참가' }).click();
  await expect(guest.getByRole('heading', { name: '대기실' })).toBeVisible();
  await readyBoth(host, guest, '링크손님');
  await expect(host.locator('.legal-dot')).toHaveCount(4);
  await cell(host, 3, 4).click();
  await expect(guest.locator('.game-board [data-color="1"]')).toHaveCount(4);
  await expect(guest.locator('.game-board [data-color="2"]')).toHaveCount(1);
  await guest.locator('.board-cell[aria-disabled="false"]').first().click();
  await expect(host.locator('.game-board .piece-stone')).toHaveCount(6);

  for (const width of [320, 360, 390]) {
    await guest.setViewportSize({ width, height: 800 });
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await guest.screenshot({ path: `${SHOTS}/online-reversi-${width}.png`, fullPage: true });
  }
  // Resign with confirmation, then the host leaves the finished room.
  await host.getByRole('button', { name: '기권하기' }).click();
  await expect(host.getByRole('button', { name: '계속 두기' })).toBeFocused();
  await host.getByRole('button', { name: '기권 확정' }).click();
  await expect(guest.locator('.result-detail')).toHaveText('상대 기권');
  await expect(host.locator('.result-detail')).toHaveText('기권');
  await host.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '나가기' }).click();
  await expect(guest.getByRole('dialog', { name: '대국 결과' })).toContainText('상대가 나갔어요.');
  await guest.getByRole('dialog', { name: '대국 결과' }).getByRole('button', { name: '나가기' }).click();

  // Host closes a waiting room: the guest is told and returns to the online lobby.
  const second = await createRoom(host, '내 말 호랑이 범이');
  await joinRoom(guest, second, '내 말 쥐 치즈');
  await guest.setViewportSize({ width: 360, height: 800 });
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await guest.screenshot({ path: `${SHOTS}/online-waiting-360.png`, fullPage: true });
  await host.getByRole('button', { name: '나가기' }).click();
  await expect(guest.getByRole('status').filter({ hasText: '방장이 나가 방이 닫혔어요.' })).toBeVisible();
  await expect(guest.getByRole('button', { name: '방 만들기' })).toBeVisible();
  await a.context.close(); await b.context.close();
});

test('same-device play uses both names', async ({ browser, baseURL }) => {
  const { context, page } = await player(browser, baseURL!, '팝친구', 'male');
  await page.goto('/');
  await page.locator('.cabinet-gomoku button').click();
  await page.getByRole('button', { name: '같은 기기에서 둘이', exact: true }).click();
  await expect(page.getByLabel('흑 이름')).toHaveValue('팝친구');
  await expect(page.getByLabel('백 이름')).toHaveValue('친구');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByLabel('백 이름').fill('a');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByLabel('백 이름')).toBeFocused();
  await expect(page.getByLabel('백 이름')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('흑 이름')).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('.field-error')).toHaveText('한글·영문·숫자 2~12자');
  await expect(page.locator('.field-error')).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/local-name-error-360.png` });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.getByLabel('흑 이름').fill('철수');
  await page.getByLabel('백 이름').fill('영희');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.locator('.turn-banner')).toHaveText('흑 · 철수 차례');
  await expect(page.locator('.match-sidebar')).toContainText('백 · 영희');
  await cell(page, 8, 8).click();
  await expect(page.locator('.turn-banner')).toHaveText('백 · 영희 차례');
  // After a refresh the restored game's names prefill the next same-device game.
  await page.reload();
  await page.locator('.cabinet-gomoku button').click();
  await expect(page.locator('.turn-banner')).toHaveText('백 · 영희 차례');
  await page.getByRole('button', { name: '새 한판 준비' }).click();
  await expect(page.getByLabel('흑 이름')).toHaveValue('철수');
  await expect(page.getByLabel('백 이름')).toHaveValue('영희');
  await context.close();
});

test('a revoked session stops polling and shows the server message', async ({ browser, baseURL }) => {
  const a = await player(browser, baseURL!, '세션방장', 'male');
  const b = await player(browser, baseURL!, '세션손님', 'female');
  await openOnline(a.page, 'gomoku');
  await openOnline(b.page, 'gomoku');
  const code = await createRoom(a.page, '내 말 소 우직이');
  await joinRoom(b.page, code, '내 말 개 멍이');
  await b.context.clearCookies({ name: 'natmal_session' });
  const alert = b.page.getByRole('alert');
  await expect(alert).toBeVisible({ timeout: 15000 });
  await expect(alert.getByRole('button', { name: '새로고침' })).toBeVisible();
  const polls: string[] = [];
  b.page.on('request', request => { if (request.url().includes('/rooms/')) polls.push(request.url()); });
  await b.page.waitForTimeout(7000);   // longer than any poll interval: nothing more is sent
  expect(polls).toHaveLength(0);
  await expect(b.page.locator('.online-reconnect')).toHaveCount(0);
  await b.page.screenshot({ path: `${SHOTS}/online-signed-out.png` });
  await a.context.close(); await b.context.close();
});

// Time-limit boundaries (60 s claim, disconnect grace) are covered by backend tests and
// src/onlineClock.test.ts; the browser only checks the countdown and the presence display.
test('countdown is shown and a closed opponent gets the disconnect grace display', async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  const a = await player(browser, baseURL!, '느린방장', 'male');
  const b = await player(browser, baseURL!, '사라진손님', 'female');
  const host = a.page, guest = b.page;
  await openOnline(host, 'gomoku');
  await openOnline(guest, 'gomoku');
  const code = await createRoom(host, '내 말 소 우직이');
  await joinRoom(guest, code, '내 말 개 멍이');
  await readyBoth(host, guest, '사라진손님');
  await expect(host.locator('.turn-timer')).toHaveText(/^내 시간 (1:00|0:[0-5]\d)$/);
  await expect(guest.locator('.turn-timer')).toHaveText(/^상대 시간 (1:00|0:[0-5]\d)$/);
  await expect(host.locator('.match-sidebar .presence')).toHaveText('접속 중');
  // Host moves; the guest disappears on their own turn: the server extends the turn (disconnect grace).
  await cell(host, 8, 8).click();
  await expect(stones(guest)).toHaveCount(1);
  await b.context.close();
  await expect(host.locator('.match-sidebar .presence')).toHaveText('연결 끊김', { timeout: 50000 });
  await expect(host.locator('.turn-timer')).toHaveText(/^상대 연결 대기 [1-5]:\d\d$/);
  await host.screenshot({ path: `${SHOTS}/online-opponent-offline.png` });
  await a.context.close();
});

test('both clocks follow the server deadline despite a client clock offset and show the same timeout result', async ({ browser, baseURL }) => {
  test.setTimeout(110000);
  const a = await player(browser, baseURL!, '시계방장', 'male');
  const b = await player(browser, baseURL!, '시계손님', 'female');
  try {
    await b.page.evaluate(() => {
      const realNow = Date.now;
      Date.now = () => realNow() + 120000;
    });
    await openOnline(a.page, 'gomoku');
    await openOnline(b.page, 'gomoku');
    const code = await createRoom(a.page, '내 말 소 우직이');
    await joinRoom(b.page, code, '내 말 개 멍이');
    await readyBoth(a.page, b.page, '시계손님');
    const snapshot = await a.page.request.get('/api/games/gomoku/rooms/current');
    expect(snapshot.ok()).toBeTruthy();
    const room = await snapshot.json();
    expect(room.turn_deadline - room.server_time).toBeGreaterThan(50);
    expect(room.turn_deadline - room.server_time).toBeLessThanOrEqual(60);
    const seconds = async (page: Page) => {
      const text = await page.locator('.turn-timer').innerText();
      const time = text.match(/(\d+):(\d{2})/)!;
      return Number(time[1]) * 60 + Number(time[2]);
    };
    const first = await seconds(a.page);
    expect(first).toBeGreaterThan(50);
    expect(Math.abs(first - await seconds(b.page))).toBeLessThanOrEqual(2);
    await a.page.waitForTimeout(2500);
    expect(await seconds(a.page)).toBeLessThan(first);
    expect(Math.abs(await seconds(a.page) - await seconds(b.page))).toBeLessThanOrEqual(2);
    await expect(a.page.locator('.match-sidebar')).not.toContainText(/\d+수 진행/);
    await expect(a.page.getByRole('dialog', { name: '대국 결과' })).toBeVisible({ timeout: 75000 });
    await expect(b.page.getByRole('dialog', { name: '대국 결과' })).toBeVisible();
    await expect(a.page.getByRole('heading', { name: '패배', exact: true })).toBeVisible();
    await expect(b.page.getByRole('heading', { name: '승리!', exact: true })).toBeVisible();
    await expect(a.page.locator('.result-detail')).toHaveText('시간 초과');
    await expect(b.page.locator('.result-detail')).toHaveText('상대 시간 초과');
  } finally {
    await a.context.close(); await b.context.close();
  }
});
