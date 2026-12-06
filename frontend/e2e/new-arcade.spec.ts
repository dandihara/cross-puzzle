import { test, expect } from './fixtures';
import { course, currentVersion } from '../src/arcadeEngine';

test.use({hasTouch:true});

test('new arcade blocks preserves three short directional presses between frames',async({page})=>{
  await enter(page,'blocks');const row=await start(page,'blocks');
  await page.evaluate(()=>{for(let i=0;i<3;i++)for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{key:'ArrowLeft',bubbles:true}));});
  await page.waitForTimeout(180);
  await page.keyboard.press('Space');await page.waitForTimeout(100);
  await finish(page);
  const ended=await page.request.get('/api/arcade/blocks/runs/'+row.id).then(r=>r.json());
  const columns=ended.state.board.flatMap((v:number,i:number)=>v?[i%10]:[]);
  expect(Math.min(...columns)).toBe(Math.min(...row.state.piece.map(([x]:number[])=>x)));
});

test('new arcade blocks queued left press precedes a later held right',async({page})=>{
  await enter(page,'blocks');await start(page,'blocks');const inputs:number[][]=[];
  page.on('request',r=>{if(r.url().endsWith('/chunks')&&r.method()==='POST')inputs.push(...r.postDataJSON().inputs);});
  await page.evaluate(()=>{
    for(const [type,key]of [['keydown','ArrowLeft'],['keyup','ArrowLeft'],['keydown','ArrowRight']])window.dispatchEvent(new KeyboardEvent(type,{key,bubbles:true}));
  });
  await page.waitForTimeout(130);await page.keyboard.up('ArrowRight');await finish(page);
  const movement=inputs.map(row=>row[1]&3).filter(Boolean);
  expect(movement[0]).toBe(1);expect(movement).toContain(2);expect(movement).not.toContain(3);
});

test('new arcade blocks native keyboard and touch taps retain each move',async({page})=>{
  await enter(page,'blocks');
  for(const mode of ['PC 키보드','모바일 터치']){
    await page.getByRole('button',{name:mode,exact:true}).click();const row=await start(page,'blocks');
    await page.evaluate(()=>{
      (window as any).__inputAbort?.abort();(window as any).__inputAbort=new AbortController();
      (window as any).__inputTimes=[];
      for(const type of ['keydown','keyup','pointerdown','pointerup'])window.addEventListener(type,e=>(window as any).__inputTimes.push({type:e.type,time:performance.now()}),{capture:true,signal:(window as any).__inputAbort.signal});
    });
    const before=Date.now();
    for(let i=0;i<3;i++)if(mode==='PC 키보드')await page.keyboard.press('ArrowLeft');else await page.getByRole('button',{name:'왼쪽 이동',exact:true}).tap();
    await page.waitForTimeout(160);
    await test.info().attach('input-events-'+mode,{body:JSON.stringify({elapsedMs:Date.now()-before,events:await page.evaluate(()=>(window as any).__inputTimes)}),contentType:'application/json'});
    if(mode==='PC 키보드')await page.keyboard.press('Space');else await page.getByRole('button',{name:'낙하',exact:true}).tap();
    await page.waitForTimeout(100);await finish(page);
    const ended=await page.request.get('/api/arcade/blocks/runs/'+row.id).then(r=>r.json());
    const columns=ended.state.board.flatMap((v:number,i:number)=>v?[i%10]:[]);
    expect(Math.min(...columns)).toBe(Math.min(...row.state.piece.map(([x]:number[])=>x)));
    await page.getByRole('button',{name:'다시 하기',exact:true}).click();
  }
});

for(const [label,ua,touches,coarse,expected] of [
  ['phone','Mozilla/5.0 (iPhone)',5,false,'모바일 터치'],
  ['touch PC','Mozilla/5.0 (Windows NT 10.0)',10,false,'PC 키보드'],
  ['coarse PC','Mozilla/5.0 (Windows NT 10.0)',10,true,'모바일 터치'],
] as const)test('new arcade input default '+label,async({page})=>{
  await page.addInitScript(({ua,touches,coarse})=>{
    Object.defineProperty(navigator,'userAgent',{get:()=>ua});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>touches});Object.defineProperty(navigator,'platform',{get:()=>ua.includes('iPhone')?'iPhone':'Win32'});
    const original=matchMedia.bind(window);window.matchMedia=q=>original(q==='(pointer:coarse)'?(coarse?'all':'not all'):q);
  },{ua,touches,coarse});
  await page.goto('/');await page.locator('.cabinet-blocks button').click();
  await expect(page.getByRole('button',{name:expected,exact:true})).toHaveAttribute('aria-pressed','true');
  const other=expected==='PC 키보드'?'모바일 터치':'PC 키보드';await page.getByRole('button',{name:other,exact:true}).click();
  await expect(page.getByRole('button',{name:other,exact:true})).toHaveAttribute('aria-pressed','true');
  await page.reload();await page.locator('.cabinet-blocks button').click();
  await expect(page.getByRole('button',{name:other,exact:true})).toHaveAttribute('aria-pressed','true');
});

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
async function paddlePoint(page: import('@playwright/test').Page,fraction:number){
  const c=(await page.locator('.new-canvas').boundingBox())!,r=(await page.getByRole('slider',{name:'패들 이동'}).boundingBox())!;
  const scale=Math.min(c.width/600,c.height/840);
  return {x:c.x+(c.width-600*scale)/2+(10+580*fraction)*scale,y:r.y+r.height/2};
}

test('new arcade honey keyboard has bear items, exactly fifteen automatic stairs and a ranked result',async({page,browserName})=>{
  await enter(page,'honey');
  await expect(page.getByText('생존 게이지를 가득 채워요.',{exact:true})).toBeVisible();
  await expect(page.locator('.new-cover-bear')).toBeVisible();
  await expect(page.locator('.new-arcade .human-avatar')).toHaveCount(0);
  await page.getByRole('button',{name:'주간 도전',exact:true}).click();
  const row=await start(page,'honey');let direction=1;
  for(let n=0;n<75;n++){
    const needed=(course as (seed:number,n:number,version?:string)=>number)(row.state.seed,n,row.state.rules_version??'arcade-v1');
    if(direction!==needed){await page.keyboard.press('ArrowLeft');direction=needed;if(!['honey-v3','honey-v4'].includes(row.version))await page.keyboard.press('ArrowRight');}else await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(45);
    if(n===21){await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','22');await page.screenshot({path:`../.local/screens/honey-item-anchor-${browserName}.png`,fullPage:true});}
  }
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','90',{timeout:5000});
  await page.screenshot({path:'../.local/screens/honey-keyboard-v1.png',fullPage:true});
  await finish(page);
  await expect(page.getByText('주간 기록 반영 완료',{exact:true})).toBeVisible();
  const board=await page.request.get('/api/arcade/honey/leaders?input_mode=keyboard&rules_version='+currentVersion('honey')).then(r=>r.json());
  expect(board.best).toBe(900);
  const other=await page.request.get('/api/arcade/honey/leaders?input_mode=touch&rules_version='+currentVersion('honey')).then(r=>r.json());
  expect(other.best).toBeNull();
});

test('new arcade honey touch controls at 320 and 390 have no overflow',async({page})=>{
  await enter(page,'honey',true);const row=await start(page,'honey');let direction=1;
  for(let i=0;i<4;i++){
    const needed=(course as (seed:number,n:number,version?:string)=>number)(row.state.seed,i,row.state.rules_version??'arcade-v1');
    if(direction!==needed){await page.getByRole('button',{name:'방향 전환',exact:true}).tap();direction=needed;if(!['honey-v3','honey-v4'].includes(row.version))await page.getByRole('button',{name:'오르기',exact:true}).tap();}else await page.getByRole('button',{name:'오르기',exact:true}).tap();
    await page.waitForTimeout(65);
  }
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
  const point=await paddlePoint(page,.3);await page.touchscreen.tap(point.x,point.y);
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
  expect(await page.request.get('/api/arcade/honey/leaders?rules_version='+currentVersion('honey')).then(r=>r.json()).then(r=>r.best)).toBe(10);
});

test('new arcade landscape blocks keep a readable board beside reachable controls',async({page,browserName})=>{
  await enter(page,'blocks',true);
  await page.setViewportSize({width:568,height:320});
  const row=await start(page,'blocks');
  const canvas=page.locator('.new-canvas');
  const box=await canvas.boundingBox();
  // The 600x840 canvas uses object-fit: contain; its CSS box alone can hide a tiny board.
  const scale=Math.min(box!.width/600,box!.height/840);
  await test.info().attach('board-geometry',{body:JSON.stringify({canvas:box,board:{width:440*scale,height:792*scale},cell:44*scale}),contentType:'application/json'});
  expect(44*scale).toBeGreaterThanOrEqual(10);
  for(const button of await page.locator('.new-touch button').all()){
    const r=(await button.boundingBox())!;
    expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.x).toBeGreaterThanOrEqual(0);expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x+r.width).toBeLessThanOrEqual(568);expect(r.y+r.height).toBeLessThanOrEqual(320);
    expect(r.x).toBeGreaterThanOrEqual(box!.x+box!.width);
  }
  expect(box!.y+box!.height).toBeLessThanOrEqual(320);
  const score=page.locator('.new-hud strong');
  expect(await score.evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
  await page.getByRole('button',{name:'회전',exact:true}).tap();await page.waitForTimeout(150);
  await page.getByRole('button',{name:'낙하',exact:true}).tap();await page.waitForTimeout(150);
  await page.screenshot({path:'../.local/screens/blocks-landscape-'+browserName+'.png'});
  for(const viewport of [{width:390,height:844},{width:1440,height:1100}]){
    await page.setViewportSize(viewport);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const portrait=await canvas.boundingBox();
    expect(44*Math.min(portrait!.width/600,portrait!.height/840)).toBeGreaterThanOrEqual(10);
    await page.screenshot({path:`../.local/screens/blocks-layout-${viewport.width}-${browserName}.png`});
  }
  await finish(page);
  const ended=await page.request.get('/api/arcade/blocks/runs/'+row.id).then(r=>r.json());
  expect(ended.ended).toBe(true);expect(ended.state.board.filter(Boolean)).toHaveLength(4);
});

test('new arcade bricks paddle target stays at least 44px and separate from launch',async({page,browserName})=>{
  await enter(page,'bricks',true);const row=await start(page,'bricks');
  for(const viewport of [{width:568,height:320},{width:390,height:844},{width:1440,height:1100}]){
    await page.setViewportSize(viewport);
    const slider=page.getByRole('slider',{name:'패들 이동'});
    const r=(await slider.boundingBox())!,launch=(await page.getByRole('button',{name:'발사',exact:true}).boundingBox())!;
    await test.info().attach('touch-geometry-'+viewport.width,{body:JSON.stringify({viewport,slider:r,launch}),contentType:'application/json'});
    expect(r.height).toBeGreaterThanOrEqual(44);expect(r.width).toBeGreaterThanOrEqual(44);
    expect(r.x+r.width+12).toBeLessThanOrEqual(launch.x+1);
    expect(r.y).toBeGreaterThanOrEqual(0);expect(r.y+r.height).toBeLessThanOrEqual(viewport.height);
    const point=await paddlePoint(page,.3);await page.touchscreen.tap(point.x,point.y);
    await expect(slider).toHaveAttribute('aria-valuenow',/^(2\d\d|3\d\d)$/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`../.local/screens/bricks-target-${viewport.width}-${browserName}.png`});
  }
  await page.setViewportSize({width:568,height:320});
  await page.getByRole('button',{name:'발사',exact:true}).tap();
  await expect(page.getByRole('button',{name:'발사',exact:true})).toHaveCount(0);
  await finish(page);
  const ended=await page.request.get('/api/arcade/bricks/runs/'+row.id).then(r=>r.json());
  expect(ended.ended).toBe(true);expect(ended.state.launched).toBe(true);
});

test('new arcade ignores a delayed leaderboard from the previous input mode',async({page})=>{
  let markKeyboard!:()=>void, releaseKeyboard!:()=>void;
  const keyboardStarted=new Promise<void>(resolve=>{markKeyboard=resolve;});
  const gate=new Promise<void>(resolve=>{releaseKeyboard=resolve;});
  await page.route('**/arcade/honey/leaders?*',async route=>{
    const keyboard=new URL(route.request().url()).searchParams.get('input_mode')==='keyboard';
    if(keyboard){markKeyboard();await gate;}
    await route.fulfill({json:{week:'2026-11-30',best:keyboard?100:200,entries:[
      {rank:1,nickname:keyboard?'PC 기록':'터치 기록',score:keyboard?100:200,mine:false},
    ]}});
  });
  try{
    // Force a keyboard initial load even on the mobile WebKit config.
    await page.addInitScript(()=>{
      const original=window.matchMedia.bind(window);
      window.matchMedia=query=>original(query==='(pointer:coarse)'?'not all':query);
    });
    await enter(page,'honey');
    await keyboardStarted;
    await page.getByRole('button',{name:'모바일 터치',exact:true}).click();
    await expect(page.getByText('터치 기록',{exact:true})).toBeVisible();
    const arrived=page.waitForResponse(r=>r.url().includes('/leaders?input_mode=keyboard'));
    releaseKeyboard();
    await (await arrived).finished();
    // Give the delivered JSON response a chance to render before checking the board.
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect(page.getByText('터치 기록',{exact:true})).toBeVisible();
    await expect(page.getByText('PC 기록',{exact:true})).toHaveCount(0);
  }finally{releaseKeyboard();}
});

test('new arcade help pauses practice but not the weekly challenge',async({page})=>{
  const fuel=page.getByRole('progressbar',{name:'생존 게이지'});
  const help=page.getByRole('dialog',{name:'게임 방법'});
  const open=page.getByRole('button',{name:'게임 방법',exact:true});
  const value=async()=>Number(await fuel.getAttribute('aria-valuenow'));
  await enter(page,'honey');await start(page,'honey');
  await open.click();await expect(help).toBeVisible();
  await page.waitForTimeout(150);
  const paused=await value();
  await page.waitForTimeout(550);
  expect(await value()).toBe(paused);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect.poll(value).toBeLessThan(paused);
  await open.click();await help.getByRole('button',{name:'확인',exact:true}).click();
  await expect(help).toBeHidden();
  await finish(page);
  await page.getByRole('button',{name:'다시 하기',exact:true}).click();
  await page.getByRole('button',{name:'주간 도전',exact:true}).click();
  await start(page,'honey');
  await open.click();await expect(help).toBeVisible();
  const running=await value();
  await expect.poll(value).toBeLessThan(running);
});

test('new arcade recovery can stop local checking without deleting a saved record',async({page})=>{
  await enter(page,'honey');await page.getByRole('button',{name:'주간 도전',exact:true}).click();
  const row=await start(page,'honey');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');
  await page.route('**/arcade/honey/runs/*/chunks',async route=>{
    if(route.request().postDataJSON().finish){
      const stored=await route.fetch();
      expect(stored.ok()).toBe(true);
      await route.abort();
    }else await route.continue();
  });
  await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();
  await page.getByRole('button',{name:'기록 저장',exact:true}).click();
  await expect(page.getByText('기록이 저장됐는지 아직 확인하지 못했어요.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'새 도전',exact:true}).click();
  await expect(page.getByText('기록 확인을 중단했어요. 이미 저장된 기록은 유지돼요.',{exact:true})).toBeVisible();
  const saved=await page.request.get('/api/arcade/honey/runs/'+row.id).then(r=>r.json());
  expect(saved.ended).toBe(true);
  expect(saved.state.score).toBe(10);
});
