import { test, expect } from './fixtures';
import { course } from '../src/arcadeEngine';

test.use({hasTouch:true});

async function enter(page: import('@playwright/test').Page,game: string,mobile=false){
  if(mobile)await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('.cabinet-'+game).getByRole('button',{name:'지금 한판!',exact:true}).click();
  await page.getByRole('button',{name:mobile?'모바일 터치':'PC 키보드',exact:true}).click();
  await expect(page.getByRole('button',{name:'게임 시작',exact:true})).toBeEnabled();
}
async function start(page: import('@playwright/test').Page,game: string){
  const response=page.waitForResponse(r=>r.url().endsWith('/arcade/'+game+'/runs')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'게임 시작',exact:true}).click();
  const row=await (await response).json();
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-phase','playing');return row;
}
async function finish(page: import('@playwright/test').Page){
  await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();
  await page.getByRole('button',{name:'기록 저장',exact:true}).click();
  await expect(page.locator('dialog[open]').getByRole('heading',{name:'이번 기록'})).toBeVisible();
}

test('new arcade honey keyboard has bear items, exactly fifteen automatic stairs and a ranked result',async({page})=>{
  await enter(page,'honey');
  await expect(page.getByText('생존 게이지를 가득 채워요.',{exact:true})).toBeVisible();
  await expect(page.locator('.new-cover-bear')).toBeVisible();
  await expect(page.locator('.new-arcade .human-avatar')).toHaveCount(0);
  await page.getByRole('button',{name:'주간 도전',exact:true}).click();
  const row=await start(page,'honey');let direction=1;
  for(let n=0;n<75;n++){
    const needed=course(row.state.seed,n);
    if(direction!==needed){await page.keyboard.press('ArrowLeft');await page.waitForTimeout(45);direction=needed;}
    await page.keyboard.press('ArrowRight');await page.waitForTimeout(45);
  }
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','90',{timeout:5000});
  await page.screenshot({path:'../.local/screens/honey-keyboard-v1.png',fullPage:true});
  await finish(page);
  await expect(page.getByText('주간 기록 반영 완료',{exact:true})).toBeVisible();
  const board=await page.request.get('/api/arcade/honey/leaders?input_mode=keyboard').then(r=>r.json());
  expect(board.best).toBe(900);
  const other=await page.request.get('/api/arcade/honey/leaders?input_mode=touch').then(r=>r.json());
  expect(other.best).toBeNull();
});

test('new arcade honey touch controls at 320 and 390 have no overflow',async({page})=>{
  await enter(page,'honey',true);await start(page,'honey');
  for(let i=0;i<4;i++){await page.getByRole('button',{name:'오르기',exact:true}).tap();await page.waitForTimeout(65);}
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','4');
  for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const buttons=page.locator('.new-touch button');for(const b of await buttons.all()){const r=await b.boundingBox();expect(r!.height).toBeGreaterThanOrEqual(44);}
  }
  await page.screenshot({path:'../.local/screens/honey-touch-v1.png',fullPage:true});
  await finish(page);
});

test('new arcade blocks keyboard and touch drop actual pieces and persist server state',async({page})=>{
  await enter(page,'blocks');const row=await start(page,'blocks');
  await page.keyboard.press('ArrowLeft');await page.waitForTimeout(100);
  await page.keyboard.press('Space');await page.waitForTimeout(100);
  await page.screenshot({path:'../.local/screens/blocks-keyboard-v1.png',fullPage:true});
  await finish(page);
  const state=await page.request.get('/api/arcade/blocks/runs/'+row.id).then(r=>r.json());
  expect(state.state.board.filter(Boolean)).toHaveLength(4);
  await page.getByRole('button',{name:'다시 하기',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'모바일 터치',exact:true}).click();
  await start(page,'blocks');await page.getByRole('button',{name:'낙하',exact:true}).tap();
  await page.waitForTimeout(100);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'../.local/screens/blocks-touch-v1.png',fullPage:true});await finish(page);
});

test('new arcade bricks touch paddle and ball clear bricks in a staged run',async({page})=>{
  await enter(page,'bricks',true);
  await expect(page.getByText('패들이 6초 동안 짧아져요. 피할 수 있어요.',{exact:true})).toBeVisible();
  const row=await start(page,'bricks');
  const track=page.getByRole('slider',{name:'패들 이동'}),r=await track.boundingBox();
  await page.touchscreen.tap(r!.x+r!.width*.3,r!.y+r!.height/2);
  await expect(track).toHaveAttribute('aria-valuenow',/^(2\d\d|3\d\d)$/);
  await page.getByRole('button',{name:'발사',exact:true}).tap();
  await expect.poll(()=>page.locator('.new-arcade').getAttribute('data-score'),{timeout:10000}).not.toBe('0');
  await page.screenshot({path:'../.local/screens/bricks-touch-v1.png',fullPage:true});await finish(page);
  const ended=await page.request.get('/api/arcade/bricks/runs/'+row.id).then(r=>r.json());
  expect(ended.ended).toBe(true);expect(ended.state.score).toBeGreaterThan(0);
});

test('new arcade chunk response loss reuses the same verified input',async({page})=>{
  await enter(page,'honey');await page.getByRole('button',{name:'주간 도전',exact:true}).click();
  await start(page,'honey');await page.keyboard.press('ArrowRight');await page.waitForTimeout(80);
  let dropped=false;
  await page.route('**/arcade/honey/runs/*/chunks',async route=>{
    if(!dropped){dropped=true;await route.fetch();await route.abort();}else await route.continue();
  });
  await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-phase','recover');
  await page.getByRole('button',{name:'같은 기록 다시 확인',exact:true}).click();
  await expect(page.getByText('주간 기록 반영 완료',{exact:true})).toBeVisible();
  expect(await page.request.get('/api/arcade/honey/leaders').then(r=>r.json()).then(r=>r.best)).toBe(10);
});
