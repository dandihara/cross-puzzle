import {test,expect} from './fixtures';
import {course,HONEY_VERSION,VERSION} from '../src/arcadeEngine';

async function enter(page:any){await page.goto('/');await page.locator('.cabinet-honey button').click();await page.getByRole('button',{name:'PC 키보드',exact:true}).click();}
async function begin(page:any){const response=page.waitForResponse((r:any)=>r.url().endsWith('/honey/runs')&&r.request().method()==='POST');await page.getByRole('button',{name:'게임 시작',exact:true}).click();return (await response).json();}
async function finish(page:any){await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();await page.getByRole('button',{name:'기록 저장',exact:true}).click();await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();}

test('honey v2 actual lobby start drains base60 and stores a ranked course with fifteen auto stairs',async({page})=>{
 await enter(page);await page.getByRole('button',{name:'주간 도전',exact:true}).click();
 const row=await begin(page);expect(row.version).toBe(HONEY_VERSION);expect(row.state.rules_version).toBe(HONEY_VERSION);
 const chunk=page.waitForResponse(r=>r.url().includes('/chunks')&&r.request().method()==='POST');
 const response=await chunk;const body=response.request().postDataJSON();const saved=await response.json();
 expect(saved.state.fuel).toBe(30000-60*body.ticks);
 let direction=1;
 for(let n=0;n<75;n++){
  const needed=course(row.state.seed,n,row.version);
  if(direction!==needed){await page.keyboard.press('ArrowLeft');await page.waitForTimeout(40);direction=needed;}
  await page.keyboard.press('ArrowRight');await page.waitForTimeout(40);
 }
 await expect(page.locator('.new-arcade')).toHaveAttribute('data-steps','90');
 await finish(page);
 const board=await page.request.get('/api/arcade/honey/leaders?rules_version=honey-v2').then(r=>r.json());
 expect(board.best).toBe(900);
 expect(await page.request.get('/api/arcade/honey/leaders').then(r=>r.json()).then(r=>r.best)).toBeNull();
});

test('honey v1 lost finish pending replays into v1 result then switches intro leaders to v2',async({page})=>{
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
