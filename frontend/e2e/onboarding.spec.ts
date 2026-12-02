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


test('first setup remains usable when artwork and fonts fail',async({page})=>{
  await page.route('**/assets/human-bases-v1.png',route=>route.abort());
  await page.route('**/fonts/**',route=>route.abort());
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('.onboarding-card')).toBeVisible();
  await page.getByRole('button',{name:'여자',exact:true}).click();
  await page.getByLabel('닉네임',{exact:true}).fill('그림없이시작');
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.room-profile h3')).toContainText('그림없이시작');
  await expect(page.locator('.hero-avatar')).toHaveAttribute('data-gender','female');
  await expect(page.locator('.cabinet-crossword button')).toBeEnabled();
});

test('recovery is available before onboarding and preserves the existing account',async({page,browser,baseURL})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'여자',exact:true}).click();
  await page.getByLabel('닉네임',{exact:true}).fill('기록친구');
  await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.getByRole('button',{name:'기록 이어하기',exact:true}).click();
  await page.getByRole('button',{name:'이어하기 코드 만들기',exact:true}).click();
  const code=await page.locator('.account-recovery .issued-code').innerText();
  const other=await browser.newContext({baseURL});
  try{
    const next=await other.newPage();await next.goto('/');
    await expect(next.locator('.onboarding-card')).toBeVisible();
    await next.getByRole('button',{name:'기록 이어하기',exact:true}).click();
    await next.getByLabel('12자리 이어하기 코드').fill('AAAA-AAAA-AAAA');
    await next.getByRole('button',{name:'계정 전환',exact:true}).click();
    await expect(next.locator('.account-recovery [role=alert]')).toBeVisible();
    await next.getByLabel('12자리 이어하기 코드').fill(code);
    await next.getByRole('button',{name:'계정 전환',exact:true}).click();
    await expect(next.locator('.lobby-shell')).toBeVisible();
    await expect(next.locator('.room-profile h3')).toContainText('기록친구');
    await expect(next.locator('.hero-avatar')).toHaveAttribute('data-gender','female');
    await next.reload();await expect(next.locator('.room-profile h3')).toContainText('기록친구');
    expect((await page.request.get('/api/me')).status()).toBe(401);
    await next.getByRole('button',{name:'기록 이어하기',exact:true}).click();
    await next.getByRole('button',{name:'이어하기 닫기',exact:true}).click();
    await expect(next.getByRole('button',{name:'기록 이어하기',exact:true})).toBeFocused();
  }finally{await other.close();}
});


test('switching to another unfinished account resets onboarding draft selection',async({page,browser,baseURL})=>{
  const source=await browser.newContext({baseURL});
  try{
    const original=await source.request.post('/api/devices',{headers:{Origin:baseURL!},data:{}});
    expect(original.ok()).toBe(true);const owner=await original.json();
    const issued=await source.request.post('/api/link-codes',{headers:{Origin:baseURL!},data:{}});
    expect(issued.ok()).toBe(true);const {code}=await issued.json();
    await page.goto('/');
    await page.getByRole('button',{name:'남자',exact:true}).click();
    await page.getByLabel('닉네임',{exact:true}).fill('이전초안');
    await page.getByRole('button',{name:'기록 이어하기',exact:true}).click();
    await page.getByLabel('12자리 이어하기 코드').fill(code);
    await page.getByRole('button',{name:'계정 전환',exact:true}).click();
    await expect(page.locator('.account-recovery')).not.toBeVisible();
    await expect(page.locator('.onboarding-card')).toBeVisible();
    await expect(page.getByLabel('닉네임',{exact:true})).toHaveValue(owner.nickname);
    await expect(page.locator('.starter-characters button[aria-pressed=true]')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'시작하기',exact:true})).toBeDisabled();
    expect((await page.request.get('/api/me').then(r=>r.json())).device_id).toBe(owner.device_id);
  }finally{await source.close();}
});
