import { test, expect } from './fixtures';
import fs from 'node:fs';

test('accessory fit review across six faces and glove pairs, with saved look', async ({ page }) => {
  test.setTimeout(120000);
  fs.mkdirSync('../.local/accessory-fit', { recursive: true });
  await page.goto('/');
  await page.getByRole('button', { name: '내 아바타 꾸미기', exact: true }).first().click();
  const dialog = page.locator('.wardrobe-dialog');
  const preview = dialog.locator('.wardrobe-preview>.human-avatar');
  await dialog.getByRole('button', { name: '스타일북', exact: true }).click();
  await dialog.getByRole('button', { name: '첫눈 산책 세트 입기', exact: true }).click();
  await dialog.getByRole('button', { name: '소품', exact: true }).click();
  await dialog.getByRole('button', { name: '골드 안경', exact: true }).click();
  for (const [gender, hairs] of [
    ['남자', ['가벼운 숏컷', '단정한 가르마', '포근한 웨이브']],
    ['여자', ['산뜻한 단발', '차분한 긴 머리', '발랄한 포니테일']],
  ] as const) {
    await dialog.getByRole('button', { name: gender, exact: true }).click();
    await dialog.getByRole('button', { name: '머리', exact: true }).click();
    await dialog.getByRole('button', { name: '머리스타일', exact: true }).click();
    for (const hair of hairs) {
      await dialog.getByRole('button', { name: hair, exact: true }).click();
      await preview.evaluate(el => { el.style.width='512px'; el.style.height='602px'; });
      await preview.screenshot({ path: `../.local/accessory-fit/${hair}.png` });
    }
  }
  await dialog.getByRole('button', { name: '남자', exact: true }).click();
  await dialog.getByRole('button', { name: '상의', exact: true }).click();
  await dialog.getByRole('button', { name: '소다 반팔', exact: true }).click();
  await dialog.getByRole('button', { name: '하의', exact: true }).click();
  await dialog.locator('.shop-items button').filter({ hasText: '민트 바캉스' }).click();
  await preview.screenshot({ path: '../.local/accessory-fit/mixed-sky-summer.png' });
  for (const [i, fashion] of ['데일리 소프트','체리 파티','첫눈 산책','민트 바캉스','라벤더 클럽','캠퍼스 프레피','소다 스포츠','숲속 피크닉','레몬 레인','달빛 파자마','마린 클럽','오렌지 스케이터','브라운 레코드','핑크 페스티벌','작은 탐험가'].entries()) {
    await dialog.locator('.shop-items button').filter({ hasText: fashion }).click();
    await preview.screenshot({ path: `../.local/accessory-fit/bottom-${i}.png` });
  }
  await dialog.locator('.shop-items button').filter({ hasText: '민트 바캉스' }).click();
  await preview.evaluate(el => { el.style.removeProperty('width'); el.style.removeProperty('height'); });
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gloves', 'mitten-blue');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-eyewear', 'round-gold');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.hero-avatar').screenshot({ path: '../.local/accessory-fit/mobile.png' });
});
