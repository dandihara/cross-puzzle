import type {Page} from '@playwright/test';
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
    expect(launch.y+launch.height+12).toBeLessThanOrEqual(r.y+1);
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


test.describe('new arcade touch regrab',()=>{
 test.use({hasTouch:true,isMobile:true});

async function enter(page:Page,game:string){
 await page.goto('/');await page.locator('.cabinet-'+game+' button').click();
 await page.getByRole('button',{name:'모바일 터치',exact:true}).click();
 const response=page.waitForResponse(r=>r.url().endsWith('/'+game+'/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'게임 시작',exact:true}).click();return (await response).json();
}
async function point(page:Page,world:number){
 const r=(await page.locator('.new-canvas').boundingBox())!,s=Math.min(r.width/600,r.height/840);
 return {x:r.x+(r.width-600*s)/2+(10+580*world/1000)*s,y:r.y+(r.height-840*s)/2+(12+1266*814/1400)*s};
}
async function finger(page:Page,browser:string){
 const cdp=browser==='chromium'?await page.context().newCDPSession(page):null;
 return {
  down:async(p:{x:number;y:number})=>{if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:0}]});else{await page.mouse.move(p.x,p.y);await page.mouse.down();}},
  move:async(p:{x:number;y:number})=>{if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,id:0}]});else await page.mouse.move(p.x,p.y,{steps:3});},
  up:async()=>{if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.mouse.up();},
  cancel:async(selector='.new-paddle-zone')=>{if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});else{await page.evaluate(selector=>{const el=document.querySelector(selector)!;el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1,pointerType:'mouse'}));if(el.hasPointerCapture(1))el.releasePointerCapture(1);},selector);await page.mouse.up();}},
  close:async()=>{await cdp?.detach();}
 };
}
for(const viewport of [{width:390,height:844},{width:568,height:320}])test('paddle regrab after release and cancellation '+viewport.width,async({page,browserName})=>{
 await page.setViewportSize(viewport);const row=await enter(page,'bricks');
 await page.evaluate(()=>{(window as any).__pointerLog=[];for(const type of ['pointerdown','pointerup','pointercancel','gotpointercapture','lostpointercapture'])window.addEventListener(type,e=>{const p=e as PointerEvent;(window as any).__pointerLog.push({type,pointerType:p.pointerType,id:p.pointerId,target:(p.target as Element).className});});});
 const slider=page.getByRole('slider',{name:'패들 이동'}),launch=page.getByRole('button',{name:'발사',exact:true}),f=await finger(page,browserName);
 const canvas=(await page.locator('.new-canvas').boundingBox())!,scale=Math.min(canvas.width/600,canvas.height/840);
 // WebKit rounds native mouse coordinates to CSS pixels; allow at most one pixel.
 const tolerance=Math.ceil(1000/(580*scale))+1;
 const reached=async(to:number)=>{await expect.poll(async()=>Math.abs(Number(await slider.getAttribute('aria-valuenow'))-to)).toBeLessThanOrEqual(tolerance);};
 const move=async(from:number,to:number)=>{await f.down(await point(page,from));await f.move(await point(page,to));await reached(to);await f.up();};
 try{
  await move(500,915);
  const p=await point(page,915);
  const hit=await page.evaluate(p=>{const target=document.elementFromPoint(p.x,p.y);return {target:target?.outerHTML.slice(0,220),slider:!!target?.closest('.new-paddle-zone')};},p);
  await test.info().attach('right-hit',{body:JSON.stringify({viewport,point:p,hit,slider:await slider.boundingBox(),launch:await launch.boundingBox()}),contentType:'application/json'});
  await page.screenshot({path:test.info().outputPath('right-before-regrab.png')});
  await move(915,650);
  expect(hit.slider).toBe(true);
  await expect(launch).toBeVisible();
  // Native touch tap at the displayed bar must also reach the slider, never launch.
  const tap=await point(page,650);await page.touchscreen.tap(tap.x,tap.y);await expect(launch).toBeVisible();
  await f.down(await point(page,650));await f.move(await point(page,915));await reached(915);
  const pointer=await page.evaluate(()=>(window as any).__pointerLog.filter((e:any)=>e.type==='gotpointercapture').at(-1).id);
  expect(await slider.evaluate((el,id)=>el.hasPointerCapture(id),pointer)).toBe(true);
  await f.cancel();
  await expect.poll(()=>slider.evaluate((el,id)=>el.hasPointerCapture(id),pointer)).toBe(false);
  await move(915,500);await expect(launch).toBeVisible();
  await launch.tap();await expect(launch).toHaveCount(0);
  await move(500,915);await move(915,650);
  await page.screenshot({path:test.info().outputPath('after-regrab.png')});
  await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
  const saved=await page.request.get('/api/arcade/bricks/runs/'+row.id).then(r=>r.json());expect(saved.ended).toBe(true);
 }finally{await f.up().catch(()=>{});await f.close();await test.info().attach('pointer-log',{body:JSON.stringify(await page.evaluate(()=>(window as any).__pointerLog)),contentType:'application/json'});}
});

for(const viewport of [{width:390,height:844},{width:568,height:320}])test('blocks buttons release cancel and press again '+viewport.width,async({page,browserName})=>{
 await page.setViewportSize(viewport);const row=await enter(page,'blocks'),inputs:number[][]=[];
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/chunks'))inputs.push(...r.postDataJSON().inputs);});
 const f=await finger(page,browserName);
 const center=async(name:string)=>{const r=(await page.getByRole('button',{name,exact:true}).boundingBox())!;return {x:r.x+r.width/2,y:r.y+r.height/2};};
 try{
  await f.down(await center('왼쪽 이동'));await page.waitForTimeout(130);await f.up();await page.waitForTimeout(80);
  await f.down(await center('오른쪽 이동'));await page.waitForTimeout(50);await f.cancel('[aria-label="오른쪽 이동"]');await page.waitForTimeout(80);
  await page.getByRole('button',{name:'오른쪽 이동',exact:true}).tap();await page.waitForTimeout(80);
  await page.getByRole('button',{name:'낙하',exact:true}).tap();await page.waitForTimeout(100);
  await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
  const movement=inputs.map(row=>row[1]&3).filter((value,i,values)=>i===0||value!==values[i-1]);
  expect(movement.slice(0,6)).toEqual([1,0,2,0,2,0]);
  const saved=await page.request.get('/api/arcade/blocks/runs/'+row.id).then(r=>r.json());expect(saved.ended).toBe(true);expect(saved.state.board.filter(Boolean)).toHaveLength(4);
  await test.info().attach('direction-inputs',{body:JSON.stringify(inputs),contentType:'application/json'});
 }finally{await f.up().catch(()=>{});await f.close();}
});
});


test.describe('new arcade honey input',()=>{
 test.use({hasTouch:true});
async function enter(page:Page){
 await page.goto('/');await page.locator('.cabinet-honey button').click();
 await page.getByRole('button',{name:'모바일 터치',exact:true}).click();
 const started=page.waitForResponse((r)=>r.url().endsWith('/honey/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'게임 시작',exact:true}).click();return (await started).json();
}
async function save(page:Page,row:any,steps:number){
 await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
 const saved=await page.request.get('/api/arcade/honey/runs/'+row.id).then(r=>r.json());
 expect(saved.state.steps).toBe(steps);expect(saved.state.score).toBe(steps*10);expect(saved.version).toBe(row.version);
}
test('honey native rapid taps and held pointer match manual stairs',async({page})=>{
 const row=await enter(page);let direction=1;
 for(let n=0;n<12;n++){
  const needed=course(row.state.seed,n,row.version),button=page.getByRole('button',{name:needed===direction?'오르기':'방향 전환',exact:true});
  if(n===0){const r=(await button.boundingBox())!;await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.waitForTimeout(180);await page.mouse.up();}
  else await button.tap();
  direction=needed;await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps',String(n+1));
 }
 await save(page,row,12);
});
test('honey pointer follow-up zero-detail click is one gesture',async({page})=>{
 const row=await enter(page);
 await page.evaluate(()=>{(window as any).__events=[];for(const type of ['pointerdown','pointerup','click'])window.addEventListener(type,e=>{if(!(e.target as Element).closest('[aria-label="오르기"]'))return;if(type==='click')Object.defineProperty(e,'detail',{value:0});(window as any).__events.push({type,detail:(e as MouseEvent).detail,pointerType:(e as PointerEvent).pointerType});},true);});
 await page.getByRole('button',{name:'오르기',exact:true}).tap();
 await page.waitForTimeout(120);
 await test.info().attach('events',{body:JSON.stringify(await page.evaluate(()=>(window as any).__events)),contentType:'application/json'});
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');await save(page,row,1);
});
test('honey standalone assistive click and focused keyboard activation survive pointer',async({page})=>{
 const row=await enter(page),button=page.getByRole('button',{name:'오르기',exact:true});
 await button.tap();await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');
 await button.dispatchEvent('click',{detail:0});await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','2');
 const needed=course(row.state.seed,2,row.version),next=page.getByRole('button',{name:needed===1?'오르기':'방향 전환',exact:true});
 await next.focus();await page.keyboard.press('Enter');await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','3');await save(page,row,3);
});

test('honey cancelled pointer can be grabbed again without losing assistive click',async({page,browserName})=>{
 const row=await enter(page),button=page.getByRole('button',{name:'오르기',exact:true}),r=(await button.boundingBox())!,point={x:r.x+r.width/2,y:r.y+r.height/2};
 if(browserName==='chromium'){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:0}]});
  await page.waitForTimeout(180);await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await cdp.detach();
 }else{
  await page.mouse.move(point.x,point.y);await page.mouse.down();await page.waitForTimeout(180);
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');
  await button.dispatchEvent('pointercancel',{pointerId:1,pointerType:'mouse'});await page.mouse.move(0,0);await page.mouse.up();
 }
 await button.dispatchEvent('click',{detail:0});await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','2');
 const needed=course(row.state.seed,2,row.version);await page.getByRole('button',{name:needed===1?'오르기':'방향 전환',exact:true}).tap();
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','3');await save(page,row,3);
});

test('honey overlapping native touch contacts each enqueue once',async({page,browserName})=>{
 test.skip(browserName!=='chromium','WebKit public API has no multitouch contacts');
 const row=await enter(page),r=(await page.getByRole('button',{name:'오르기',exact:true}).boundingBox())!;
 await page.evaluate(()=>window.addEventListener('click',e=>{if((e.target as Element).closest('[aria-label="오르기"]'))Object.defineProperty(e,'detail',{value:0});},true));
 const cdp=await page.context().newCDPSession(page),a={x:r.x+r.width/2-5,y:r.y+r.height/2,id:0},b={...a,x:a.x+10,id:1};
 try{
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[b]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForTimeout(120);await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','2');
  await save(page,row,2);
 }finally{await cdp.detach();}
});
for(const ending of ['blur','capture loss'] as const)test('honey independent assistive click after pointer '+ending,async({page})=>{
 const row=await enter(page),button=page.getByRole('button',{name:'오르기',exact:true}),r=(await button.boundingBox())!;
 await page.evaluate(()=>{(window as any).__gesture=[];for(const type of ['pointerdown','pointerup','lostpointercapture','click'])window.addEventListener(type,e=>{const p=e as PointerEvent;(window as any).__gesture.push({type,id:p.pointerId,buttons:p.buttons,x:p.clientX,y:p.clientY,target:(p.target as Element).getAttribute('aria-label'),time:performance.now()});},true);});
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','1');
 const id=await page.evaluate(()=>(window as any).__gesture.find((e:any)=>e.type==='pointerdown').id);
 if(ending==='blur')await button.evaluate((el,id)=>{window.dispatchEvent(new Event('blur'));el.releasePointerCapture(id);},id);
 else await button.evaluate((el,id)=>el.releasePointerCapture(id),id);
 await page.mouse.move(0,0);await page.mouse.up();
 await button.dispatchEvent('click',{detail:0});
 await test.info().attach('gesture-ending',{body:JSON.stringify(await page.evaluate(()=>(window as any).__gesture)),contentType:'application/json'});
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','2');await save(page,row,2);
});

});
