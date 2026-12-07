import {test,expect} from './fixtures';
import {course,replay,HONEY_RECOVERY_VERSION as HONEY_VERSION,VERSION} from '../src/arcadeEngine';
test.use({hasTouch:true});

async function enter(page:any){await page.goto('/');await page.locator('.cabinet-honey button').click();await page.getByRole('button',{name:'PC 키보드',exact:true}).click();}
async function begin(page:any){const response=page.waitForResponse((r:any)=>r.url().endsWith('/honey/runs')&&r.request().method()==='POST');await page.getByRole('button',{name:'게임 시작',exact:true}).click();return (await response).json();}
async function finish(page:any){await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();}

test('honey v4 actual lobby start drains base90 and stores a ranked course with fifteen auto stairs',async({page})=>{
 await enter(page);await page.getByRole('button',{name:'주간 도전',exact:true}).click();
 const row=await begin(page);expect(row.version).toBe(HONEY_VERSION);expect(row.state.rules_version).toBe(HONEY_VERSION);
 const chunk=page.waitForResponse(r=>r.url().includes('/chunks')&&r.request().method()==='POST');
 const response=await chunk;const body=response.request().postDataJSON();const saved=await response.json();
 expect(saved.state.fuel).toBe(30000-90*body.ticks);
 let direction=1;
 for(let n=0;n<75;n++){
  const needed=course(row.state.seed,n,row.version);
  if(direction!==needed){await page.keyboard.press('ArrowLeft');direction=needed;}else await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(40);
 }
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','90');
 await finish(page);
 const board=await page.request.get('/api/arcade/honey/leaders?rules_version=honey-v4').then(r=>r.json());
 expect(board.best).toBe(900);
 expect(await page.request.get('/api/arcade/honey/leaders').then(r=>r.json()).then(r=>r.best)).toBeNull();
});

test('bricks v2 actual launch replays faster movement and saves the new pool',async({page})=>{
 await page.goto('/');await page.locator('.cabinet-bricks button').click();
 await page.getByRole('button',{name:'PC 키보드',exact:true}).click();await page.getByRole('button',{name:'주간 도전',exact:true}).click();
 const started=page.waitForResponse(r=>r.url().endsWith('/bricks/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'게임 시작',exact:true}).click();const row=await (await started).json();expect(row.version).toBe('bricks-v2');
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-phase','playing');
 const sent=page.waitForResponse(r=>r.url().includes('/bricks/runs/')&&r.url().endsWith('/chunks'));
 await page.keyboard.press('Space');const response=await sent,body=response.request().postDataJSON(),stored=await response.json();
 expect(response.ok()).toBe(true);expect(stored.state).toEqual(replay(row.state,body.ticks,body.inputs));
 const launch=body.inputs.find((input:number[])=>input[1]&128);expect(launch).toBeDefined();
 // The faster ball can already miss a stationary paddle before the 100-tick chunk.
 const ticks=launch[0]+10,inputs=body.inputs.filter((input:number[])=>input[0]<ticks);
 const early=replay(row.state,ticks,inputs);expect(early.launched).toBe(true);expect(early.balls).toHaveLength(1);
 const legacy=structuredClone(row.state);delete legacy.rules_version;
 expect(early.balls).not.toEqual(replay(legacy,ticks,inputs).balls);
 await finish(page);
 const result=await page.request.get('/api/arcade/bricks/runs/'+row.id).then(r=>r.json());expect(result.ended).toBe(true);expect(result.version).toBe('bricks-v2');
 const board=await page.request.get('/api/arcade/bricks/leaders?rules_version=bricks-v2').then(r=>r.json());expect(board.best).toBe(result.state.score);
 expect(await page.request.get('/api/arcade/bricks/leaders').then(r=>r.json()).then(r=>r.best)).toBeNull();
});

test('honey v1 lost finish pending replays into v1 result then switches intro leaders to v4',async({page})=>{
 await page.goto('/');const headers={origin:new URL(page.url()).origin};
 const me=await page.request.get('/api/me').then(r=>r.json());
 const row=await page.request.post('/api/arcade/honey/runs',{headers,data:{request_id:crypto.randomUUID(),input_mode:'touch',ranked:true}}).then(r=>r.json());
 expect(row.version).toBe(VERSION);
 const body={sequence:0,ticks:2,inputs:[[0,32,500],[1,0,500]],finish:true};
 expect((await page.request.post('/api/arcade/honey/runs/'+row.id+'/chunks',{headers,data:body})).ok()).toBe(true);
 await page.evaluate(({owner,id,body})=>{localStorage.setItem('playpop:arcade-input-mode',JSON.stringify('keyboard'));localStorage.setItem('playpop:arcade-pending:'+owner+':honey',JSON.stringify({id,body}));},{owner:me.device_id,id:row.id,body});
 const oldBoard=page.waitForResponse(r=>r.url().includes('/honey/leaders')&&new URL(r.url()).searchParams.get('rules_version')===VERSION);
 await page.locator('.cabinet-honey button').click();
 await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();const restored=await (await oldBoard).json();expect(restored.best).toBe(10);expect(restored.input_mode).toBe('touch');
 await expect(page.locator('.new-records')).toContainText('모바일 터치');
 const current=page.waitForResponse(r=>r.url().includes('/honey/leaders')&&new URL(r.url()).searchParams.get('rules_version')===HONEY_VERSION);
 await page.getByRole('button',{name:'다시 하기',exact:true}).click();
 const intro=await (await current).json();expect(intro.best).toBeNull();expect(intro.input_mode).toBe('keyboard');
 await expect(page.getByRole('button',{name:'PC 키보드',exact:true})).toHaveAttribute('aria-pressed','true');
 const saved=await page.request.get('/api/arcade/honey/runs/'+row.id).then(r=>r.json());expect(saved.ended).toBe(true);expect(saved.state.score).toBe(10);
 const next=await begin(page);expect(next.version).toBe(HONEY_VERSION);await finish(page);
});

for(const mode of ['keyboard','touch'] as const)test('honey v4 single turn climbs exactly once with '+mode,async({page})=>{
 await enter(page);if(mode==='touch')await page.getByRole('button',{name:'모바일 터치',exact:true}).click();
 const row=await begin(page);let direction=1;
 for(let i=0;i<6;i++){
  const needed=course(row.state.seed,i,row.version),turn=direction!==needed;
  if(mode==='keyboard')await page.keyboard.press(turn?'ArrowLeft':'ArrowRight');
  else await page.getByRole('button',{name:turn?'방향 전환':'오르기',exact:true}).tap();
  direction=needed;
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps',String(i+1));
  await page.waitForTimeout(70);
  await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps',String(i+1));
 }
 await finish(page);
 const stored=await page.request.get('/api/arcade/honey/runs/'+row.id).then(r=>r.json());
 expect(stored.state.steps).toBe(6);expect(stored.state.score).toBe(60);
 await page.getByRole('button',{name:'다시 하기',exact:true}).click();
 const wrong=await begin(page);
 if(mode==='keyboard')await page.keyboard.press('ArrowLeft');else await page.getByRole('button',{name:'방향 전환',exact:true}).tap();
 await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
 const fallen=await page.request.get('/api/arcade/honey/runs/'+wrong.id).then(r=>r.json());
 expect(fallen.state.steps).toBe(0);expect(fallen.state.over).toBe(true);
});

for(const [game,version,inputs] of [
 ['honey','honey-v2',[[0,32,500],[1,0,500]]],
 ['honey','honey-v3',[[0,32,500],[1,0,500]]],
 ['bricks','arcade-v1',[[0,128,500],[1,0,500]]],
] as const)test(game+' old '+version+' pending restores its own board before new start',async({page})=>{
 await page.goto('/');const headers={origin:new URL(page.url()).origin};
 const me=await page.request.get('/api/me').then(r=>r.json());
 const row=await page.request.post('/api/arcade/'+game+'/runs',{headers,data:{request_id:crypto.randomUUID(),input_mode:'touch',ranked:true,rules_version:version}}).then(r=>r.json());
 const active=await page.request.get('/api/arcade/'+game+'/runs/'+row.id).then(r=>r.json());expect(active.ended).toBe(false);expect(active.version).toBe(version);
 const body={sequence:0,ticks:2,inputs,finish:true};
 const result=await page.request.post('/api/arcade/'+game+'/runs/'+row.id+'/chunks',{headers,data:body}).then(r=>r.json());expect(result.ended).toBe(true);
 await page.evaluate(({owner,game,id,body})=>{localStorage.setItem('playpop:arcade-input-mode',JSON.stringify('keyboard'));localStorage.setItem('playpop:arcade-pending:'+owner+':'+game,JSON.stringify({id,body}));},{owner:me.device_id,game,id:row.id,body});
 const oldBoard=page.waitForResponse(r=>r.url().includes('/'+game+'/leaders')&&new URL(r.url()).searchParams.get('rules_version')===version);
 await page.locator('.cabinet-'+game+' button').click();await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
 const board=await (await oldBoard).json();expect(board.input_mode).toBe('touch');expect(board.best).toBe(result.state.score);
 const saved=await page.request.get('/api/arcade/'+game+'/runs/'+row.id).then(r=>r.json());expect(saved).toEqual(result);
 await page.getByRole('button',{name:'다시 하기',exact:true}).click();
 const nextResponse=page.waitForResponse(r=>r.url().endsWith('/'+game+'/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'게임 시작',exact:true}).click();const next=await (await nextResponse).json();expect(next.version).toBe(game==='honey'?'honey-v4':'bricks-v2');
 await finish(page);
});
