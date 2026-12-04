import { test, expect } from './fixtures';
import fs from 'node:fs';

test('clothing item cards show garments alone and keep equipment on save', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '코디샵', exact: true }).first().click();
  const dialog = page.locator('.wardrobe-dialog');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [category, count] of [['상의', 19], ['하의', 16], ['신발', 16]] as const) {
      await dialog.getByRole('navigation', { name: '코디샵 분류' }).getByRole('button', { name: category, exact: true }).click();
      await expect(dialog.locator('.shop-items button')).toHaveCount(count);
      await expect(dialog.locator('.shop-items .human-avatar')).toHaveCount(0);
      await expect(dialog.locator('.shop-items button>svg')).toHaveCount(count);
      expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
      await dialog.locator('.shop-items').screenshot({ path: `../.local/screens/clothing-only-${category}-${width}.png` });
      await dialog.locator('.shop-items button').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
      await dialog.locator('.shop-items button').first().screenshot({ path: `../.local/screens/clothing-only-first-${category}-${width}.png` });
    }
  }
  await dialog.getByRole('button', { name: '상의', exact: true }).click();
  await dialog.getByRole('button', { name: '소다 반팔', exact: true }).click();
  await dialog.getByRole('button', { name: '하의', exact: true }).click();
  await dialog.getByRole('button', { name: '기본 네이비 반바지', exact: true }).click();
  await dialog.getByRole('button', { name: '신발', exact: true }).click();
  await dialog.getByRole('button', { name: '기본 흰 운동화', exact: true }).click();
  await expect(dialog.locator('.wardrobe-preview>.human-avatar')).toHaveAttribute('data-outfit', 'sky');
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-outfit', 'sky');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-bottom', 'navy-shorts');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-shoes', 'white-sneakers');
});

test('fifteen fashion looks, separate zodiac hats, accessories and dye stay equipped across games', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 2000 });
  await page.goto('/');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-hat', 'none');
  await expect(page.getByRole('button', { name: '코디샵', exact: true }).first()).toBeEnabled();
  await page.getByRole('button', { name: '코디샵', exact: true }).first().click();
  const dialog = page.locator('.wardrobe-dialog');
  await dialog.getByRole('button', { name: '여자', exact: true }).click();
  await dialog.getByRole('button', { name: '스타일북', exact: true }).click();
  await expect(dialog.locator('.fashion-presets button')).toHaveCount(15);
  await dialog.locator('.fashion-presets').screenshot({ path: '../.local/screens/fashion-female-15.png' });
  await dialog.getByRole('button', { name: '첫눈 산책 세트 입기', exact: true }).click();
  await dialog.getByRole('button', { name: '머리', exact: true }).click();
  await expect(dialog.locator('.shop-items button')).toHaveCount(13);
  await dialog.getByRole('button', { name: '토끼 모자', exact: true }).click();
  await dialog.getByRole('button', { name: '머리스타일', exact: true }).click();
  await dialog.getByRole('button', { name: '발랄한 포니테일', exact: true }).click();
  await dialog.getByRole('button', { name: '염색', exact: true }).click();
  await dialog.getByRole('button', { name: '체리 핑크', exact: true }).click();
  await dialog.getByRole('button', { name: '소품', exact: true }).click();
  await dialog.getByRole('button', { name: '핑크 별 안경', exact: true }).click();
  await dialog.getByRole('button', { name: '손 소품', exact: true }).click();
  await dialog.getByRole('button', { name: '반짝 별 풍선', exact: true }).click();
  const preview = dialog.locator('.wardrobe-preview>.human-avatar');
  const expected = { 'data-outfit': 'winter', 'data-bottom': 'winter', 'data-shoes': 'winter', 'data-hat': 'rabbit',
    'data-hair': 'pony', 'data-hair-color': 'pink', 'data-eyewear': 'star-pink', 'data-held': 'balloon-star', 'data-neckwear': 'fluffy-blue', 'data-gloves': 'mitten-blue' };
  for (const [key, value] of Object.entries(expected)) await expect(preview).toHaveAttribute(key, value);
  await preview.evaluate(el => { el.style.width = '512px'; el.style.height = '602px'; });
  await preview.screenshot({ path: '../.local/screens/equipped-avatar.png' });
  await preview.evaluate(el => { el.style.removeProperty('width'); el.style.removeProperty('height'); });
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  for (const [key, value] of Object.entries(expected)) await expect(page.locator('.hero-avatar')).toHaveAttribute(key, value);
  for (const game of ['crossword', 'gomoku', 'reversi']) {
    await page.locator(`.cabinet-${game}`).getByRole('button', { name: /지금 한판!/ }).click();
    if (game === 'crossword') await page.getByRole('button', { name: '스테이지 1', exact: true }).click();
    const avatar = game === 'crossword' ? page.locator('.player-card .human-avatar') : page.locator('.board-intro .human-avatar');
    for (const [key, value] of Object.entries(expected)) await expect(avatar).toHaveAttribute(key, value);
    await page.getByRole('button', { name: game === 'crossword' ? '게임 로비' : '← 게임 로비', exact: true }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '코디샵', exact: true }).first().click();
  await expect(dialog.getByRole('navigation', { name: '코디샵 분류' }).getByRole('button')).toHaveCount(5);
  expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: '../.local/screens/shop-mobile.png', fullPage: true });
});

test('capture all twelve hats on all six hairstyles for wearing-fit review', async ({ page }) => {
  test.setTimeout(120000);
  fs.mkdirSync('../.local/hat-fit', { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.goto('/');
  const open = page.getByRole('button', { name: '코디샵', exact: true }).first();
  await expect(open).toBeEnabled(); await open.click();
  const dialog = page.locator('.wardrobe-dialog');
  const preview = dialog.locator('.wardrobe-preview>.human-avatar');
  await preview.evaluate(el => { el.style.width='256px'; el.style.height='328px'; });
  const hats = ['쥐','소','호랑이','토끼','용','뱀','말','양','원숭이','닭','개','돼지'];
  const styles = [
    ['male','남자','short','가벼운 숏컷'], ['male','남자','side','단정한 가르마'], ['male','남자','wavy','포근한 웨이브'],
    ['female','여자','bob','산뜻한 단발'], ['female','여자','long','차분한 긴 머리'], ['female','여자','pony','발랄한 포니테일'],
  ];
  for (const [gender, label, hair, hairLabel] of styles) {
    await dialog.getByRole('button', { name: label, exact: true }).click();
    await dialog.getByRole('button', { name: '머리', exact: true }).click();
    await dialog.getByRole('button', { name: '머리스타일', exact: true }).click();
    await dialog.getByRole('button', { name: hairLabel, exact: true }).click();
    await dialog.getByRole('button', { name: '모자', exact: true }).click();
    for (let index=0; index<hats.length; index++) {
      await dialog.getByRole('button', { name: `${hats[index]} 모자`, exact: true }).click();
      await expect(preview).toHaveAttribute('data-hair', hair);
      await dialog.evaluate(el => { el.scrollTop = 0; });
      await dialog.locator('.dialog-body').evaluate(el => { el.scrollTop = 0; });
      await preview.screenshot({ path: `../.local/hat-fit/${gender}-${hair}-${index}.png` });
    }
  }
});
