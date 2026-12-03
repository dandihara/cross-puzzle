import { test, expect } from './fixtures';

const musicSource = /\/audio\/lobby(?:-[a-f0-9]{12}\.webm|\.wav)$/;

test('lobby music stays lazy, plays a supported transport, and stops on navigation', async ({ page }) => {
  const requestedAudio: string[] = [];
  page.on('request', request => { if (request.url().includes('/audio/')) requestedAudio.push(request.url()); });
  await page.addInitScript(() => {
    const media: HTMLMediaElement[] = [];
    (window as any).__audio = media;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { if (!media.includes(this)) media.push(this); return play.call(this); };
  });
  await page.goto('/');
  await expect(page.locator('.cabinet-gomoku button')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).__audio.length)).toBe(0);
  expect(requestedAudio).toEqual([]);
  await page.getByRole('button', { name: '♪ 배경음 꺼짐', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__audio.some((a: HTMLMediaElement) => /\/audio\/lobby(?:-[a-f0-9]{12}\.webm|\.wav)$/.test(a.src) && !a.paused && a.currentTime > 0))).toBe(true);
  const selected = await page.evaluate(() => (window as any).__audio.find((a: HTMLMediaElement) => /\/audio\/lobby/.test(a.src)).src);
  expect(selected).toMatch(musicSource);
  if (await page.evaluate(() => !!new Audio().canPlayType('audio/webm;codecs=opus'))) expect(selected).toMatch(/lobby-[a-f0-9]{12}\.webm$/);
  await page.getByRole('button', { name: '효과음 꺼짐', exact: true }).click();
  await page.locator('.cabinet-gomoku button').click();
  await expect(page.getByRole('heading', { name: '우리의 말을 골라요' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__audio.filter((a: HTMLMediaElement) => /\/audio\/lobby/.test(a.src)).every((a: HTMLMediaElement) => a.paused))).toBe(true);
  await page.getByRole('button', { name: '같은 기기에서 둘이', exact: true }).click();
  await page.getByRole('button', { name: '게임 시작', exact: true }).click();
  await expect(page.locator('.game-board')).toBeVisible();
  await page.getByRole('gridcell', { name: /^8행 8열 빈 칸/ }).click();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => (window as any).__audio.filter((a: HTMLMediaElement) => a.src.endsWith('/audio/placement.wav')).length)).toBe(1);
  await page.getByRole('button', { name: '효과음 켜짐', exact: true }).click();
  await page.getByRole('gridcell', { name: /^8행 9열 빈 칸/ }).click();
  await expect(page.locator('.game-board .piece-stone')).toHaveCount(2);
  expect(await page.evaluate(() => (window as any).__audio.filter((a: HTMLMediaElement) => a.src.endsWith('/audio/placement.wav')).length)).toBe(1);
  await page.getByRole('button', { name: '← 게임 로비', exact: true }).click();
  await expect(page.getByRole('button', { name: '♪ 배경음 켜짐', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__audio.some((a: HTMLMediaElement) => /\/audio\/lobby/.test(a.src) && !a.paused))).toBe(true);
  await page.getByRole('button', { name: '♪ 배경음 켜짐', exact: true }).click();
  expect(await page.evaluate(() => (window as any).__audio.every((a: HTMLMediaElement) => a.paused))).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: '♪ 배경음 꺼짐', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '효과음 꺼짐', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/audio-lobby-mobile.png', fullPage: true });
});

test('unsupported Opus falls back to canonical WAV without requesting compressed music', async ({page}) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function(type: string) { return type.includes('webm') ? '' : original.call(this, type); };
  });
  const requests: string[]=[];
  page.on('request',request=>{if(request.url().includes('/audio/'))requests.push(request.url());});
  await page.goto('/');await expect(page.locator('.lobby-shell')).toBeVisible();
  expect(requests).toEqual([]);
  await page.getByRole('button',{name:'♪ 배경음 꺼짐',exact:true}).click();
  await expect.poll(()=>requests.some(url=>url.endsWith('/audio/lobby.wav'))).toBe(true);
  expect(requests.some(url=>url.endsWith('.webm'))).toBe(false);
});
