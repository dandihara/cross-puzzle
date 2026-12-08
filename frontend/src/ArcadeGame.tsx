import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, readCache, writeCache } from './api';
import type { Profile } from './game';
import { AudioControls, playArcadeEffect } from './AudioControls';
import { initial, nextPiece, replay, step, type State, type Kind, type InputMode } from './arcadeEngine';
import * as arcadeRules from './arcadeEngine';
import { loadArt, paint } from './arcadeCanvas';
import './new-arcade.css';

type Run = { id: string; week: string; version: string; input_mode: InputMode; ranked: boolean; sequence: number; state: State; ended: boolean };
type Chunk = { sequence: number; ticks: number; inputs: number[][]; finish: boolean };
type Pending = { id: string; body: Chunk };
type Summary = { unlocked: number; best: number; album: number[] };
type Leaders = { input_mode?: InputMode; week: string; best: number | null; entries: { rank: number; nickname: string; score: number; mine: boolean }[] };
const TITLES = { honey:'꿀따러가세', blocks:'블록팡', bricks:'통통브릭' };
const INSTRUCTIONS = {
 honey: ['← 전환하며 오르기 · → 오르기','전환하며 오르기 · 오르기 버튼'],
 blocks: ['← → 이동 · ↑ 회전 · ↓ 내리기 · Space 낙하','이동 · 회전 · 내리기 · 낙하 버튼'],
 bricks: ['← → 패들 이동 · Space 발사','아래 조작 영역을 드래그 · 발사 버튼'],
};
const ITEMS = {
 honey: [['꿀통','생존 게이지를 가득 채워요.',4],['날개 꿀방울','무적 상태로 15계단을 자동으로 올라가요.',5]],
 bricks: [['멀티볼','공이 늘어나요. 최대 5개까지!',4],['확대','패들이 12초 동안 길어져요.',5],['축소','패들이 6초 동안 짧아져요. 피할 수 있어요.',6]],
 blocks: [],
} as const;
function ArtSprite({kind,index}: {kind: Kind;index: number}) {
 const file=kind==='honey'?'forest-items-v1':'paddle-items-v1';
 return <span class="new-item-art" aria-hidden="true" style={{backgroundImage:"url('/assets/arcade/"+file+".png')",backgroundPosition:(index%4*100/3)+'% '+(Math.floor(index/4)*50)+'%'}} />;
}
export default function ArcadeGame({kind,onBack}: {kind: Kind;onBack:()=>void}) {
 const [inputMode,setInputMode]=useState<InputMode>(()=>{
  const selected=readCache<InputMode>('playpop:arcade-input-mode');
  if(selected==='keyboard'||selected==='touch')return selected;
  const coarse=matchMedia('(pointer:coarse)').matches;
  const mobile=navigator.maxTouchPoints>0&&(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  return coarse||mobile?'touch':'keyboard';
 });
 const [ranked,setRanked]=useState(false),[startStage,setStartStage]=useState(1);
 const [phase,setPhaseState]=useState('intro'),[snapshot,setSnapshot]=useState<State>(initial(kind,1));
 const [message,setMessage]=useState(''),[loaded,setLoaded]=useState(false),[artFailed,setArtFailed]=useState(false),[artRetry,setArtRetry]=useState(0);
 const [summary,setSummary]=useState<Summary>({unlocked:1,best:0,album:[]});
 const [leaders,setLeaders]=useState<Leaders>({week:'',best:null,entries:[]});
 const [help,setHelp]=useState(false),[confirm,setConfirm]=useState(false),[saved,setSaved]=useState(false);
 const [owner,setOwner]=useState('');
 const refreshGeneration=useRef(0),helpOpen=useRef(false);
 const canvas=useRef<HTMLCanvasElement>(null),helpDialog=useRef<HTMLDialogElement>(null),result=useRef<HTMLDialogElement>(null),exit=useRef<HTMLDialogElement>(null);
 const phaseRef=useRef('intro'),sim=useRef<State>(initial(kind,1)),run=useRef<Run|null>(null),log=useRef<number[][]>([]);
 const art=useRef<Record<string,HTMLImageElement>>({}),held=useRef(0),pulses=useRef<number[]>([]),target=useRef(500),pending=useRef<Pending|null>(null);
 const honeyPointerClicks=useRef(new WeakSet<EventTarget>()),honeyReleasedPointers=useRef(new Set<number>());
 const sending=useRef(false),finishing=useRef(false),alive=useRef(true),lastEffect=useRef(-1),createId=useRef<string|null>(null);
 const base='/arcade/'+kind,cache='playpop:arcade-pending:'+owner+':'+kind;
 // Old engine bundles have no selector and retain the original API payload.
 const versionSelector=Reflect.get(arcadeRules,'currentVersion') as ((game:Kind)=>string)|undefined;
 const rulesVersion=versionSelector?.(kind);
 useEffect(()=>{let live=true;void api<Profile>('/me').then(p=>{if(live)setOwner(p.device_id);}).catch(()=>setMessage('계정을 다시 연결해 주세요.'));return()=>{live=false;};},[]);
 function phaseTo(next: string){honeyPointerClicks.current=new WeakSet();honeyReleasedPointers.current.clear();phaseRef.current=next;setPhaseState(next);if(next==='intro'){setLeaders({week:'',best:null,entries:[]});void refresh();}}
 async function refresh(reportError=false,version=rulesVersion,mode=inputMode) {
  const generation=++refreshGeneration.current;
  const latest=()=>alive.current&&generation===refreshGeneration.current;
  try{
   const [a,b]=await Promise.all([api<Summary>(base+'/summary'),api<Leaders>(base+'/leaders?input_mode='+mode+(version?'&rules_version='+encodeURIComponent(version):''))]);
   if(latest()){setSummary(a);setLeaders(b);}
  }catch{
   if(latest()&&reportError)setMessage('기록을 불러오지 못했어요. 다시 확인해 주세요.');
  }
 }
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;refreshGeneration.current++;};},[]);
 useEffect(()=>{void refresh(true);
  return ()=>{refreshGeneration.current++;held.current=0;pulses.current=[];};
 },[kind,inputMode]);
 function changeInputMode(mode: InputMode){
  writeCache('playpop:arcade-input-mode',mode);
  if(mode===inputMode)return;
  refreshGeneration.current++;
  createId.current=null;
  setLeaders({week:'',best:null,entries:[]});
  setMessage('');
  setInputMode(mode);
 }
 useEffect(()=>{let live=true;setLoaded(false);setArtFailed(false);
  void loadArt(kind).then(images=>{if(live){art.current=images;setLoaded(true);}}).catch(()=>{if(live)setArtFailed(true);});
  return()=>{live=false;};
 },[kind,artRetry]);
 async function flush() {
  const current=run.current;if(!current||sending.current||current.ended)return;
  if(!pending.current){
   const ticks=Math.min(250,sim.current.tick-current.state.tick);
   if(!ticks&&!finishing.current)return;
   const body: Chunk={sequence:current.sequence,ticks,
    inputs:log.current.filter(e=>e[0]>=current.state.tick&&e[0]<current.state.tick+ticks).map(e=>[e[0]-current.state.tick,e[1],e[2]]),
    finish:finishing.current&&sim.current.tick-current.state.tick<=250};
   pending.current={id:current.id,body};writeCache(cache,pending.current);
  }
  sending.current=true;
  try{
   const operation=pending.current;
   const next=await api<Run>(base+'/runs/'+operation.id+'/chunks','POST',operation.body);
   if(!alive.current)return;
   const tail=log.current.filter(e=>e[0]>=next.state.tick).map(e=>[e[0]-next.state.tick,e[1],e[2]]);
   sim.current=replay(next.state,Math.max(0,sim.current.tick-next.state.tick),tail);
   log.current=log.current.filter(e=>e[0]>=next.state.tick);run.current=next;
   pending.current=null;writeCache(cache,null);
   if(next.ended){
    sim.current=next.state;setSnapshot({...next.state});setSaved(true);phaseTo('result');void refresh(false,next.version,next.input_mode).catch(()=>{});
   }else if(phaseRef.current==='recover'){phaseTo(finishing.current?'saving':'playing');setMessage('');}
  }catch(error){
   if(alive.current){held.current=0;pulses.current=[];phaseTo('recover');setMessage(error instanceof Error?error.message:'기록을 저장하지 못했어요. 같은 기록을 다시 확인해 주세요.');}
  }finally{
   sending.current=false;
   if(alive.current&&phaseRef.current!=='recover'&&run.current&&!run.current.ended&&(finishing.current||sim.current.tick-run.current.state.tick>=100))void flush();
  }
 }
 function finish(){
  if(!run.current||run.current.ended)return;
  finishing.current=true;held.current=0;pulses.current=[];setConfirm(false);phaseTo('saving');void flush();
 }
 async function start(){
  if(phaseRef.current==='starting')return;
  phaseTo('starting');setMessage('');setSaved(false);createId.current??=crypto.randomUUID();
  try{
   const row=await api<Run>(base+'/runs','POST',{request_id:createId.current,input_mode:inputMode,ranked,stage:ranked?1:startStage,...(rulesVersion?{rules_version:rulesVersion}:{})});
   if(!alive.current)return;
   createId.current=null;run.current=row;sim.current=structuredClone(row.state);log.current=[];pending.current=null;
   finishing.current=false;held.current=0;pulses.current=[];target.current=500;lastEffect.current=-1;
   setSnapshot({...row.state});phaseTo('playing');canvas.current?.focus({preventScroll:true});
  }catch(error){if(alive.current){phaseTo('intro');setMessage(error instanceof Error?error.message:'시작하지 못했어요.');if(error instanceof ApiError&&error.status<500)createId.current=null;}}
 }
 async function recoverSaved(){
  const operation=readCache<Pending>(cache);if(!operation)return;
  phaseTo('saving');setMessage('이전 기록을 확인하고 있어요.');
  try{
   const next=await api<Run>(base+'/runs/'+operation.id+'/chunks','POST',operation.body);
   if(!alive.current)return;
   run.current=next;sim.current=structuredClone(next.state);log.current=[];pending.current=null;writeCache(cache,null);
   if(next.ended){setSaved(true);setSnapshot({...next.state});phaseTo('result');void refresh(false,next.version,next.input_mode).catch(()=>{});}
   else{finishing.current=true;void flush();}
  }catch(error){if(alive.current){phaseTo('recover');setMessage(error instanceof Error?error.message:'이전 기록을 확인하지 못했어요.');}}
 }
 useEffect(()=>{if(loaded&&owner)void recoverSaved();},[loaded,owner]);
 useEffect(()=>{
  const dialogs:[[boolean,HTMLDialogElement|null],[boolean,HTMLDialogElement|null],[boolean,HTMLDialogElement|null]]=[
   [help,helpDialog.current],[phase==='result',result.current],[confirm,exit.current]];
  for(const [open,node]of dialogs){if(open&&node&&!node.open)node.showModal();if(!open&&node?.open)node.close();}
 },[help,phase,confirm]);
 useEffect(()=>{
  if(!loaded)return;let raf=0,last=performance.now(),acc=0,lastUi=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const frame=(now: number)=>{
   const dt=Math.min(200,now-last);last=now;
   if(phaseRef.current==='playing'&&!document.hidden&&(!helpOpen.current||run.current?.ranked)){
    acc+=dt;
    while(acc>=20&&phaseRef.current==='playing'){
     acc-=20;
     const state=sim.current;
     let mask=held.current;
     const next=pulses.current[0];
     if(next!==undefined&&!(state.previous&next)){if(next===1||next===2)mask&=~3;mask|=next;pulses.current.shift();}
     else if(next!==undefined&&[1,2,8].includes(next))mask&=~next;
     if(mask!==state.mask||target.current!==state.target)log.current.push([state.tick,mask,target.current]);
     step(state,mask,target.current);
     if(state.event_tick>lastEffect.current){lastEffect.current=state.event_tick;if(['clear','pop','honey','boost','land','bounce'].includes(state.event))playArcadeEffect(state.event);}
     if(state.over)finish();
    }
    if(run.current&&sim.current.tick-run.current.state.tick>=100)void flush();
   }else acc=0;
   if(canvas.current)paint(canvas.current,sim.current,art.current,reduced.matches);
   if(now-lastUi>100||(kind==='honey'&&phaseRef.current==='playing')){lastUi=now;setSnapshot({...sim.current});}
   raf=requestAnimationFrame(frame);
  };
  raf=requestAnimationFrame(frame);
  const stopHeld=()=>{honeyPointerClicks.current=new WeakSet();honeyReleasedPointers.current.clear();held.current=0;pulses.current=[];target.current=sim.current.paddle??500;};
  const key=(e: KeyboardEvent,down: boolean)=>{
   if(phaseRef.current!=='playing'||run.current?.input_mode!=='keyboard'||document.querySelector('dialog[open]'))return;
   const bit=kind==='honey'?(e.key==='ArrowLeft'?64:e.key==='ArrowRight'?32:0):e.key==='ArrowLeft'?1:e.key==='ArrowRight'?2:
    kind==='blocks'?(e.key==='ArrowUp'?4:e.key==='ArrowDown'?8:e.code==='Space'?16:0):e.code==='Space'?128:0;
   if(!bit)return;e.preventDefault();
   if([1,2,8].includes(bit)){if(down){if(!e.repeat)pulses.current.push(bit);held.current|=bit;}else {held.current&=~bit;target.current=sim.current.paddle??500;}}
   else if(down&&!e.repeat)pulses.current.push(bit);
  };
  const kd=(e: KeyboardEvent)=>key(e,true),ku=(e: KeyboardEvent)=>key(e,false);
  const endOutside=(e: PointerEvent)=>{if(kind==='honey'&&!(e.target instanceof Element&&e.target.closest('.new-honey .new-touch button'))){honeyPointerClicks.current=new WeakSet();honeyReleasedPointers.current.clear();}};
  const visibility=()=>{stopHeld();if(document.hidden&&phaseRef.current==='playing'){if(run.current?.ranked)finish();else phaseTo('paused');}};
  window.addEventListener('pointerup',endOutside,true);window.addEventListener('pointercancel',endOutside,true);
  window.addEventListener('keydown',kd);window.addEventListener('keyup',ku);window.addEventListener('blur',stopHeld);document.addEventListener('visibilitychange',visibility);
  return()=>{cancelAnimationFrame(raf);window.removeEventListener('pointerup',endOutside,true);window.removeEventListener('pointercancel',endOutside,true);window.removeEventListener('keydown',kd);window.removeEventListener('keyup',ku);window.removeEventListener('blur',stopHeld);document.removeEventListener('visibilitychange',visibility);};
 },[loaded,owner,inputMode]);
 function touch(bit: number,hold=false){
  return {onPointerDown:(e: PointerEvent)=>{if(phaseRef.current!=='playing')return;e.preventDefault();if(kind==='honey'){honeyReleasedPointers.current.delete(e.pointerId);honeyPointerClicks.current.add(e.currentTarget!);}(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);if(hold)held.current|=bit;pulses.current.push(bit);},
   onPointerUp:(e: PointerEvent)=>{held.current&=~bit;if(kind==='honey'){if((e.currentTarget as HTMLElement).contains(document.elementFromPoint(e.clientX,e.clientY)))honeyReleasedPointers.current.add(e.pointerId);else honeyPointerClicks.current.delete(e.currentTarget!);}},onPointerCancel:(e: PointerEvent)=>{held.current&=~bit;if(kind==='honey'){honeyReleasedPointers.current.delete(e.pointerId);honeyPointerClicks.current.delete(e.currentTarget!);}},onLostPointerCapture:(e: PointerEvent)=>{held.current&=~bit;if(kind==='honey'&&!honeyReleasedPointers.current.delete(e.pointerId))honeyPointerClicks.current.delete(e.currentTarget!);},
   // A pointer gesture already queued its pulse on down, even if its click has detail 0.
   onKeyDown:(e: KeyboardEvent)=>{if(kind==='honey'&&(e.key==='Enter'||e.key===' '))honeyPointerClicks.current.delete(e.currentTarget!);},
   onClick:(e: MouseEvent)=>{const pointer=kind==='honey'&&(honeyPointerClicks.current.delete(e.currentTarget!)||Boolean((e as PointerEvent).pointerType));if(!pointer&&e.detail===0&&phaseRef.current==='playing')pulses.current.push(bit);}};
 }
 const busy=['starting','saving'].includes(phase),intro=phase==='intro'||phase==='starting';
 const upcoming=kind==='blocks'?nextPiece(snapshot):null;
 function movePaddle(e: PointerEvent){
  const r=canvas.current!.getBoundingClientRect(),scale=Math.min(r.width/600,r.height/840);
  const left=r.left+(r.width-600*scale)/2+10*scale;
  target.current=Math.max(0,Math.min(1000,Math.round((e.clientX-left)/(580*scale)*1000)));
 }
 function toggleHelp(open: boolean){
  helpOpen.current=open;honeyPointerClicks.current=new WeakSet();honeyReleasedPointers.current.clear();held.current=0;pulses.current=[];target.current=sim.current.paddle??500;setHelp(open);
 }
 function openMenu(){honeyPointerClicks.current=new WeakSet();honeyReleasedPointers.current.clear();held.current=0;pulses.current=[];if(!run.current?.ranked)phaseTo('paused');setConfirm(true);}
 return <main class={'new-arcade new-'+kind} data-game={kind} data-phase={phase} data-score={snapshot.score} data-steps={snapshot.steps??0}>
  <header class="new-header"><button class="chrome-button new-home" aria-label="게임 로비" onClick={()=>{if(['playing','paused','recover'].includes(phase))openMenu();else onBack();}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg></button>
   <h1>{TITLES[kind]}</h1>{phase==='playing'&&<button class="chrome-button new-menu" aria-label="게임 메뉴" onClick={openMenu}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg></button>}<button class="new-help" aria-label="게임 방법" onClick={()=>toggleHelp(true)}><img src="/assets/playpop-rules-icon-v1.png" alt=""/></button></header>
  {message&&<p class="status-message" role="status">{message}</p>}
  {intro?<section class="new-setup">
   <div class={'new-cover cover-'+kind}>{kind==='honey'?<span class="new-cover-bear"/>:<span class={'new-cover-pieces cover-pieces-'+kind}/>}</div>
   <div class="new-start">
    <div class="new-switch" role="group" aria-label="조작 방식">{(['keyboard','touch'] as const).map(m=><button class="chrome-button" aria-pressed={inputMode===m} onClick={()=>changeInputMode(m)} disabled={busy}>{m==='keyboard'?'PC 키보드':'모바일 터치'}</button>)}</div>
    <p>{INSTRUCTIONS[kind][inputMode==='keyboard'?0:1]}</p>
    {ITEMS[kind].length>0&&<ul class="new-item-list">{ITEMS[kind].map(([title,description,index])=><li><ArtSprite kind={kind} index={index}/><div><strong>{title}</strong><p>{description}</p></div></li>)}</ul>}
    {kind==='blocks'&&<p>가로줄을 채워 블록을 터뜨리세요. 위까지 쌓이면 끝나요.</p>}
    <div class="new-switch" role="group" aria-label="도전 방식"><button class="chrome-button" aria-pressed={!ranked} disabled={busy} onClick={()=>{createId.current=null;setRanked(false);}}> {kind==='bricks'?'스테이지':'연습'} </button><button class="chrome-button" aria-pressed={ranked} disabled={busy} onClick={()=>{createId.current=null;setRanked(true);setStartStage(1);}}>주간 도전</button></div>
    {kind==='bricks'&&!ranked&&<label>스테이지 <select value={startStage} disabled={busy} onChange={e=>{createId.current=null;setStartStage(Number(e.currentTarget.value));}}>{Array.from({length:summary.unlocked},(_,i)=><option value={i+1}>{i+1}</option>)}</select></label>}
    {ranked&&<p class="new-note">이번 주 같은 코스 · 조작별 순위. 다른 화면으로 이동하면 도전이 끝나요.</p>}
    {artFailed?<p role="alert">그림을 불러오지 못했어요. <button class="chrome-button" onClick={()=>setArtRetry(v=>v+1)}>다시 불러오기</button></p>:<button class="orange-button" disabled={!loaded||!owner||busy} onClick={()=>void start()}>{busy?'준비 중…':loaded?'게임 시작':'그림 준비 중…'}</button>}
   </div></section>:<section class="new-play">
    <div class="new-hud" aria-live="off"><strong>{snapshot.score.toLocaleString()}점</strong><span>{kind==='honey'?snapshot.steps+'계단':kind==='blocks'?snapshot.lines+'줄':'스테이지 '+Math.min(12,snapshot.stage)+' · 기회 '+snapshot.lives}</span>{upcoming&&<div class="new-next" aria-label="다음 블록"><span>다음</span><div class="new-next-grid">{Array.from({length:16},(_,i)=><i class={upcoming.piece.some(([x,y])=>x===i%4&&y===Math.floor(i/4))?'filled':''} style={{backgroundColor:['#32bbf4','#ffda55','#ff8e98','#b5ea63','#bc98ed','#74d9b4','#f9b075'][upcoming.color-1]}}/>)}</div></div>}</div>
    {kind==='honey'&&<div class="new-fuel" role="progressbar" aria-label="생존 게이지" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(snapshot.fuel/300)}><span style={{width:snapshot.fuel/300+'%'}}/></div>}
    {kind==='honey'&&snapshot.boost>0&&<p class="new-power" role="status">무적 상승 · {snapshot.boost}계단</p>}
    <div class="new-playfield"><canvas ref={canvas} tabIndex={0} role="img" aria-label={TITLES[kind]+' 게임 화면'} class={'new-canvas '+(!matchMedia('(prefers-reduced-motion: reduce)').matches&&snapshot.event==='clear'&&snapshot.tick-snapshot.event_tick<8?'new-impact':'')}/>
    {inputMode==='touch'&&<div class="new-touch" aria-label="터치 조작">
     {kind==='honey'?<><button class="chrome-button" aria-label="방향 전환" {...touch(64)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9a8 8 0 1 1-1 7M4 9V3M4 9h6"/></svg></button><button class="orange-button" aria-label="오르기" {...touch(32)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button></>:kind==='blocks'?<>
      <button class="chrome-button" aria-label="왼쪽 이동" {...touch(1,true)}>←</button><button class="chrome-button" aria-label="회전" {...touch(4)}>↻</button><button class="chrome-button" aria-label="오른쪽 이동" {...touch(2,true)}>→</button><button class="chrome-button" aria-label="내리기" {...touch(8,true)}>↓</button><button class="orange-button" aria-label="낙하" {...touch(16)}>⇓</button>
     </>:<><div class="new-paddle-zone" role="slider" tabIndex={0} aria-label="패들 이동" aria-valuemin={0} aria-valuemax={1000} aria-valuenow={Math.round(snapshot.paddle)}
       onPointerDown={e=>{if(phaseRef.current!=='playing')return;e.currentTarget.setPointerCapture(e.pointerId);movePaddle(e);}}
       onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;movePaddle(e);}}
       onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();target.current=Math.max(0,Math.min(1000,target.current+(e.key==='ArrowRight'?50:-50)));}}}/>
      {!snapshot.launched&&phase==='playing'&&<button class="orange-button new-launch" aria-label="발사" {...touch(128)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 12 8-12 8z"/></svg></button>}</>}
    </div>}</div>
    {phase==='paused'&&<button class="orange-button" onClick={()=>phaseTo('playing')}>계속하기</button>}
    {phase==='recover'&&<div class="new-recover"><p>기록이 저장됐는지 아직 확인하지 못했어요.</p><button class="orange-button" disabled={sending.current} onClick={()=>void (pending.current?flush():recoverSaved())}>같은 기록 다시 확인</button><button class="chrome-button" onClick={()=>{if(sending.current)return;writeCache(cache,null);pending.current=null;run.current=null;finishing.current=false;phaseTo('intro');setMessage('기록 확인을 중단했어요. 이미 저장된 기록은 유지돼요.');}}>새 도전</button></div>}
    {phase==='saving'&&<p role="status">기록을 확인하고 있어요…</p>}
   </section>}
  {(intro||phase==='result')&&<section class="new-records"><h2>내 앨범</h2><div class="new-album">{Array.from({length:6},(_,i)=><span class={summary.album.includes(i)?'earned':''} aria-label={summary.album.includes(i)?'목표 '+(i+1)+' 달성':'목표 '+(i+1)+' 미달성'}>{summary.album.includes(i)?'★':'☆'}</span>)}</div><p>최고 {summary.best.toLocaleString()}점</p>
   <h2>주간 순위</h2><p>{leaders.week&&leaders.week+' 시작 · '}{(leaders.input_mode??inputMode)==='keyboard'?'PC 키보드':'모바일 터치'}</p>
   {leaders.entries.length?<ol class="new-leaders">{leaders.entries.map(e=><li class={e.mine?'mine':''}><span>{e.rank}</span><strong>{e.nickname}</strong><span>{e.score.toLocaleString()}점</span></li>)}</ol>:<p>이번 주 첫 기록을 남겨 보세요.</p>}
   {leaders.best!==null&&<p>내 주간 최고 {leaders.best.toLocaleString()}점</p>}
  </section>}
  <dialog ref={helpDialog} class="retro-dialog new-dialog" aria-labelledby="new-help-title" onCancel={()=>toggleHelp(false)} onClose={()=>{if(!helpDialog.current?.open)toggleHelp(false);}}><div class="dialog-body"><h2 id="new-help-title">게임 방법</h2><p>{INSTRUCTIONS[kind][inputMode==='keyboard'?0:1]}</p>{kind==='honey'?<><p>곰이 향한 방향으로 올라가요. 계단이 반대로 이어지면 방향을 바꿔 주세요.</p><p>게이지가 바닥나거나 발을 헛디디면 끝나요. 높이 올라가도 감소 속도에는 상한이 있어요.</p></>:kind==='blocks'?<p>가로줄을 채우면 사라져요. 점선은 떨어질 위치예요.</p>:<p>공을 튕겨 벽돌을 모두 깨면 다음 스테이지예요. 모든 공을 놓치면 기회가 하나 줄어요. 총 12스테이지예요.</p>}
    {ITEMS[kind].map(([title,description,index])=><p class="new-help-item"><ArtSprite kind={kind} index={index}/><span><b>{title}</b> · {description}</span></p>)}
    <p>앨범 목표: {kind==='honey'?'24·75·150·300·600·1,000계단':kind==='blocks'?'1·5·10·20·40·80줄':'1·2·4·6·9·12스테이지 완료'}.</p><AudioControls scene="board"/>
    <p>주간 도전은 같은 주차·규칙·코스로 진행해요. 광고 부활이나 추가 지급은 없어요. 입력 기록을 서버에서 계산한 뒤 반영해요.</p><button class="orange-button" onClick={()=>toggleHelp(false)}>확인</button></div></dialog>
  <dialog ref={result} class="retro-dialog new-dialog" aria-labelledby="new-result-title" onCancel={()=>{setSaved(false);phaseTo('intro');}} onClose={()=>{if(phaseRef.current==='result')phaseTo('intro');}}>
   <div class="dialog-body"><h2 id="new-result-title">{snapshot.won?'모두 완성!':'이번 기록'}</h2><p class="new-result-score">{snapshot.score.toLocaleString()}점</p><p>{saved?(run.current?.ranked?'주간 기록 반영 완료':'내 기록 저장 완료'):'기록 확인 중'}</p><button class="orange-button" onClick={()=>{phaseTo('intro');setMessage('');}}>다시 하기</button><button class="chrome-button" onClick={onBack}>게임 로비</button></div></dialog>
  <dialog ref={exit} class="retro-dialog new-dialog" aria-labelledby="new-exit-title" onCancel={()=>{setConfirm(false);if(phaseRef.current==='paused')phaseTo('playing');}} onClose={()=>setConfirm(false)}><div class="dialog-body"><h2 id="new-exit-title">게임 메뉴</h2><p>{run.current?.ranked?'주간 도전의 시간은 계속 흘러요.':'잠시 쉬었다 이어 할 수 있어요.'}</p><button class="chrome-button" onClick={()=>{setConfirm(false);if(phaseRef.current==='paused')phaseTo('playing');}}>계속하기</button><button class="orange-button" onClick={finish}>기록 저장</button></div></dialog>
 </main>;
}
