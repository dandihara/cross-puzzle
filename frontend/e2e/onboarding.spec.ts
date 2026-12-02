import { test, expect } from '@playwright/test';

for (const gender of ['male', 'female'] as const) test(`first visit chooses ${gender} in basic clothes and keeps an editable nickname`, async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const form = page.locator('.onboarding-card');
  await expect(form).toBeVisible();
  await expect(form.locator('.human-avatar')).toHaveCount(2);
  await expect(form.locator('.human-avatar[data-outfit="basic"][data-hat="none"]')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'시작하기',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:gender === 'male' ? '남자' : '여자',exact:true}).click();
  await page.getByLabel('닉네임',{exact:true}).fill('팝친구');
  await page.screenshot({path:`../.local/screens/onboarding-${gender}.png`,fullPage:true});
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender',gender);
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-outfit','basic');
  await expect(page.locator('.room-profile h3')).toContainText('팝친구');
  await page.reload();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.onboarding-card')).toHaveCount(0);
  await page.getByRole('button',{name:'내 아바타 꾸미기',exact:true}).first().click();
  await page.getByLabel('내 닉네임').fill('새이름');
  await page.getByRole('button',{name:'저장',exact:true}).click();
  await expect(page.locator('.wardrobe-dialog')).not.toBeVisible();
  await page.reload();
  await expect(page.locator('.room-profile h3')).toContainText('새이름');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender',gender);
});

test('invalid nickname stays on setup and can be corrected', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('.onboarding-card')).toBeVisible();
  await page.getByRole('button',{name:'여자',exact:true}).click();
  await page.getByLabel('닉네임',{exact:true}).fill('관리자');
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.starter-characters button[aria-pressed="true"]')).toHaveAccessibleName('여자');
  await page.getByLabel('닉네임',{exact:true}).fill('팝소녀');
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender','female');
});
