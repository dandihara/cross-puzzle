import {test,expect} from './fixtures';
import {course} from '../src/arcadeEngine';
test.use({hasTouch:true});
for(const mode of ['keyboard','touch'] as const)test('honey v4 falling gauge gains once per stair with '+mode,async({page})=>{
 await page.goto('/');await page.locator('.cabinet-honey button').click();
 await page.getByRole('button',{name:mode==='keyboard'?'PC 키보드':'모바일 터치',exact:true}).click();
 const started=page.waitForResponse(r=>r.url().endsWith('/honey/runs')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'게임 시작',exact:true}).click();const row=await (await started).json();expect(row.version).toBe('honey-v4');
 const root=page.locator('.new-arcade'),fuel=page.getByRole('progressbar',{name:'생존 게이지'});
 await expect(root).toHaveAttribute('data-phase','playing');
 const value=async()=>Number(await fuel.getAttribute('aria-valuenow'));
 await expect.poll(value).toBeLessThanOrEqual(75);
 let direction=1,turns=0;
 for(let n=0;n<6;n++){
  const needed=course(row.state.seed,n,row.version),turn=needed!==direction;
  await page.evaluate(({mode,step})=>{
   const host=window as any;host.__fuelProbe?.cleanup();
   const gauge=document.querySelector('[aria-label="생존 게이지"]')!,root=document.querySelector('.new-arcade')!;
   const probe={baseline:null as null|{time:number;value:number;steps:number},samples:[] as {time:number;value:number;steps:number}[],cleanup:()=>{}};
   const sample=()=>({time:performance.now(),value:Number(gauge.getAttribute('aria-valuenow')),steps:Number(root.getAttribute('data-steps'))});
   const observer=new MutationObserver(()=>{if(probe.baseline)probe.samples.push(sample());});
   const event=mode==='touch'?'pointerdown':'keydown';
   const input=()=>{if(Number(root.getAttribute('data-steps'))===step){probe.baseline=sample();probe.samples=[probe.baseline];}};
   window.addEventListener(event,input,{capture:true,once:true});
   observer.observe(gauge,{attributes:true,attributeFilter:['aria-valuenow']});
   observer.observe(root,{attributes:true,attributeFilter:['data-steps']});
   probe.cleanup=()=>{observer.disconnect();window.removeEventListener(event,input,true);};host.__fuelProbe=probe;
  },{mode,step:n});
  try{
  if(turn)turns++;
  if(mode==='keyboard')await page.keyboard.press(turn?'ArrowLeft':'ArrowRight');
  else await page.getByRole('button',{name:turn?'방향 전환':'오르기',exact:true}).tap();
  direction=needed;
  await expect(root).toHaveAttribute('data-steps',String(n+1));
  const probe=await page.evaluate(()=>{const p=(window as any).__fuelProbe;return {baseline:p.baseline,samples:p.samples};});
  expect(probe.baseline).not.toBeNull();
  expect(probe.baseline.steps).toBe(n);
  expect(probe.samples.every((s:{steps:number})=>s.steps===n||s.steps===n+1)).toBe(true);
  expect(Math.max(...probe.samples.filter((s:{steps:number})=>s.steps===n+1).map((s:{value:number})=>s.value))).toBeGreaterThan(probe.baseline.value);
  }finally{
   const raw=await page.evaluate(()=>{const p=(window as any).__fuelProbe;p.cleanup();delete (window as any).__fuelProbe;return {baseline:p.baseline,samples:p.samples};});
   await test.info().attach('fuel-input-'+n,{body:JSON.stringify(raw),contentType:'application/json'});
  }
 }
 expect(turns).toBeGreaterThan(0);
 const after=await value();await expect.poll(value).toBeLessThan(after);
 await page.getByRole('button',{name:'게임 메뉴',exact:true}).click();
 const paused=await value();await page.waitForTimeout(150);expect(await value()).toBe(paused);
 await page.getByRole('button',{name:'기록 저장',exact:true}).click();await expect(page.getByRole('dialog',{name:'이번 기록'})).toBeVisible();
 const result=await page.request.get('/api/arcade/honey/runs/'+row.id).then(r=>r.json());
 expect(result.version).toBe('honey-v4');expect(result.state.steps).toBe(6);expect(result.state.score).toBe(60);
});
