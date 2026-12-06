/** arcade-v1. Integer-only mirror of backend/arcade_rules.py; parity is tested in CI. */
export type Kind = 'honey' | 'blocks' | 'bricks';
export type InputMode = 'keyboard' | 'touch';
export type State = { game: Kind; seed: number; rng: number; tick: number; score: number; over: boolean; won: boolean; mask: number; target: number; previous: number; event: string; event_tick: number; stage: number; [key: string]: any };
export const VERSION = 'arcade-v1';
export const HONEY_VERSION = 'honey-v2';
export const HONEY_TUNED_VERSION = 'honey-v3';
export const HONEY_RECOVERY_VERSION = 'honey-v4';
export const BRICKS_VERSION = 'bricks-v2';
export function currentVersion(game: Kind) { return game==='honey'?HONEY_RECOVERY_VERSION:game==='bricks'?BRICKS_VERSION:VERSION; }
const HONEY_PATTERNS=['10001110','10010110','10011010','10011100','10100110','10101010','10101100','10110010','10110100','11000110','11001010','11001100','11010010','11010100'];
export const MAX_TICKS = 60000;
const SHAPES = [[[0,1],[1,1],[2,1],[3,1]],[[1,0],[2,0],[1,1],[2,1]],[[1,0],[0,1],[1,1],[2,1]],[[0,0],[0,1],[1,1],[2,1]],[[2,0],[0,1],[1,1],[2,1]],[[1,0],[2,0],[0,1],[1,1]],[[0,0],[1,0],[1,1],[2,1]]];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
function random(s: State,n: number) { s.rng=(s.rng*1664525+1013904223)%4294967296;return s.rng%n; }
function event(s: State,name: string) { s.event=name;s.event_tick=s.tick; }
export function course(seed: number,n: number,version: string=HONEY_VERSION) {
 if(version===VERSION)return n<5?1:((seed+Math.floor(n/5)*1103515245)%4294967296)%7<4?1:-1;
 if(version!==HONEY_VERSION&&version!==HONEY_TUNED_VERSION&&version!==HONEY_RECOVERY_VERSION)throw new Error('Unsupported honey rules');
 if(n<3)return 1;
 const block=Math.floor((n-3)/8),offset=(n-3)%8;
 let mixed=(seed^Math.imul(block+1,0x9e3779b9))>>>0;
 mixed=Math.imul(mixed^(mixed>>>16),0x85ebca6b)>>>0;
 mixed=Math.imul(mixed^(mixed>>>13),0xc2b2ae35)>>>0;
 mixed=(mixed^(mixed>>>16))>>>0;
 return (HONEY_PATTERNS[mixed%HONEY_PATTERNS.length][offset]==='1'?1:-1)*(block===0?-1:(mixed>>>31?1:-1));
}
export function fits(s: State,piece: number[][],x: number,y: number) { return piece.every(([dx,dy])=>x+dx>=0&&x+dx<10&&y+dy>=0&&y+dy<18&&!s.board[(y+dy)*10+x+dx]); }
function spawn(s: State) {
 if(!s.bag.length){s.bag=[0,1,2,3,4,5,6];for(let i=6;i>0;i--){const j=random(s,i+1);[s.bag[i],s.bag[j]]=[s.bag[j],s.bag[i]];}}
 const shape=s.bag.pop()!;s.piece=clone(SHAPES[shape]);s.color=1+shape;s.px=3;s.py=0;s.gravity=0;s.lock=0;
 if(!fits(s,s.piece,s.px,s.py))s.over=true;
}
function lockPiece(s: State) {
 for(const [dx,dy]of s.piece)s.board[(s.py+dy)*10+s.px+dx]=s.color;
 const rows=Array.from({length:18},(_,y)=>s.board.slice(y*10,y*10+10) as number[]);
 const remaining=rows.filter(row=>row.includes(0)),removed=18-remaining.length;
 s.board=[...Array(removed*10).fill(0),...remaining.flat()];s.lines+=removed;s.score+=[0,100,280,500,800][removed];
 event(s,removed?'clear':'land');spawn(s);
}
function stage(s: State) {
 s.bricks=[];
 for(let row=0;row<5+Math.min(2,Math.floor(s.stage/5));row++)for(let col=0;col<10;col++){
  if((col+row+s.stage)%7===0)continue;
  const hp=s.stage>=4&&(col+row)%4===0?2:1;s.bricks.push([col*90+55,row*52+130,hp,row*10+col]);
 }
 s.balls=[];s.items=[];s.launched=false;s.width=170;s.effect_until=0;
}
export function initial(game: Kind,seed: number,version: string=currentVersion(game)): State {
 if(version!==VERSION&&!(game==='honey'&&[HONEY_VERSION,HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION].includes(version))&&!(game==='bricks'&&version===BRICKS_VERSION))throw new Error('Unsupported game rules');
 const s: State={game,seed,rng:seed,tick:0,score:0,over:false,won:false,mask:0,target:500,previous:0,event:'',event_tick:-100,stage:1};
 if(game==='honey'){Object.assign(s,{steps:0,direction:1,fuel:30000,boost:0,boost_at:0,honey:0});if(version!==VERSION)s.rules_version=version;}
 else if(game==='blocks'){Object.assign(s,{board:Array(180).fill(0),bag:[],lines:0});spawn(s);}
 else {Object.assign(s,{paddle:500,width:170,lives:3,effect_until:0});stage(s);if(version!==VERSION)s.rules_version=version;}
 return s;
}
export function nextPiece(s: State): {piece: number[][];color:number} {
 const preview=clone(s);spawn(preview);return {piece:preview.piece,color:preview.color};
}
function climb(s: State) {
 if(s.direction!==course(s.seed,s.steps,s.rules_version??VERSION)){s.over=true;event(s,'fall');return;}
 s.steps++;s.score+=10;if(s.rules_version===HONEY_RECOVERY_VERSION&&!s.boost)s.fuel=Math.min(30000,s.fuel+600);event(s,'step');
 if(s.steps%24===0){s.fuel=30000;s.honey++;event(s,'honey');}
 if(s.steps%100===75&&s.boost===0){s.boost=15;s.boost_at=s.tick+4;event(s,'boost');}
}
function honeyTick(s: State,pressed: number) {
 if(s.boost){if(s.tick>=s.boost_at){s.direction=course(s.seed,s.steps,s.rules_version??VERSION);climb(s);s.boost--;s.boost_at=s.tick+4;}return;}
 s.fuel=Math.max(0,s.fuel-([HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION].includes(s.rules_version)?90:s.rules_version===HONEY_VERSION?60:20)-Math.min(5,Math.floor(s.steps/200)));
 if(!s.fuel){s.over=true;event(s,'fall');return;}
 if(pressed&64)s.direction*=-1;
 if((pressed&32)||([HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION].includes(s.rules_version)&&(pressed&64)))climb(s);
}
function blocksTick(s: State,mask: number,pressed: number) {
 if((mask&3)&&((pressed&3)||s.tick%5===0)){const x=s.px+(mask&2?1:-1);if(fits(s,s.piece,x,s.py))s.px=x;}
 if(pressed&4){const rotated=s.piece.map(([x,y]: number[])=>[3-y,x]);for(const dx of[0,-1,1,-2,2])if(fits(s,rotated,s.px+dx,s.py)){s.piece=rotated;s.px+=dx;break;}}
 if(pressed&16){while(fits(s,s.piece,s.px,s.py+1))s.py++;lockPiece(s);return;}
 s.gravity++;
 if(s.gravity>=(mask&8?3:Math.max(10,40-Math.floor(s.lines/4)*2))){s.gravity=0;if(fits(s,s.piece,s.px,s.py+1))s.py++;}
 if(fits(s,s.piece,s.px,s.py+1))s.lock=0;else if(++s.lock>=18)lockPiece(s);
}
function power(s: State,kind: string) {
 if(kind==='multi'&&s.balls.length){const b=s.balls[0];for(const vx of[-7,7])if(s.balls.length<5)s.balls.push([b[0],b[1],vx,-9]);}
 else if(kind==='wide'){s.width=238;s.effect_until=s.tick+600;}
 else if(kind==='small'){s.width=136;s.effect_until=s.tick+300;}
 event(s,kind);
}
function bricksTick(s: State,mask: number,pressed: number) {
 let target=s.paddle+(mask&2?18:mask&1?-18:0);if(!(mask&3))target=s.target;
 s.paddle+=Math.max(-18,Math.min(18,target-s.paddle));s.paddle=Math.max(Math.floor(s.width/2),Math.min(1000-Math.floor(s.width/2),s.paddle));
 if(s.effect_until&&s.tick>=s.effect_until){s.width=170;s.effect_until=0;}
 if(!s.launched){if(pressed&128){s.launched=true;s.balls=[[s.paddle,1215,4,-10]];}return;}
 for(const b of s.balls){
 // Keep each collision step at legacy size while doubling travel per tick.
 for(let sub=0;sub<(s.rules_version===BRICKS_VERSION?2:1);sub++){
  const oldX=b[0],oldY=b[1];b[0]+=b[2];b[1]+=b[3];
  if(b[0]<14||b[0]>986){b[0]=Math.max(14,Math.min(986,b[0]));b[2]*=-1;}
  if(b[1]<35){b[1]=35;b[3]=Math.abs(b[3]);}
  if(b[3]>0&&oldY<=1234&&b[1]>=1234&&Math.abs(b[0]-s.paddle)<=Math.floor(s.width/2)+12){
   b[1]=1234;b[2]=Math.max(-9,Math.min(9,Math.trunc((b[0]-s.paddle)/12)))||2;b[3]=-Math.max(6,12-Math.floor(Math.abs(b[2])/2));event(s,'bounce');
  }
  for(const brick of s.bricks){if(brick[2]&&Math.abs(b[0]-brick[0])<52&&Math.abs(b[1]-brick[1])<30){
   brick[2]--;if(Math.abs(oldY-brick[1])>=30){b[3]*=-1;b[1]=oldY<brick[1]?brick[1]-31:brick[1]+31;}else{b[2]*=-1;b[0]=oldX<brick[0]?brick[0]-53:brick[0]+53;}s.score+=10;event(s,'pop');
   if(!brick[2]&&[7,17].includes(brick[3]%20)){let kind=brick[3]%20===7?'multi':'wide';if(s.stage>=4&&brick[3]===17)kind='small';s.items.push([brick[0],brick[1],kind]);}break;
  }}
  if(s.rules_version===BRICKS_VERSION){if(b[0]<14){b[0]=14;b[2]=Math.abs(b[2]);}else if(b[0]>986){b[0]=986;b[2]=-Math.abs(b[2]);}}
 }
 }
 s.balls=s.balls.filter((b: number[])=>b[1]<1370);
 for(const item of s.items){item[1]+=7;if(item[1]>=1220&&item[1]<=1270&&Math.abs(item[0]-s.paddle)<=Math.floor(s.width/2)+15){power(s,item[2]);item[1]=1500;}}
 s.items=s.items.filter((item: any[])=>item[1]<1400);
 if(s.bricks.every((b: number[])=>!b[2])){s.score+=300;s.stage++;event(s,'clear');if(s.stage>12){s.over=true;s.won=true;}else stage(s);}
 else if(!s.balls.length){s.lives--;s.launched=false;s.items=[];s.width=170;s.effect_until=0;event(s,'life');if(!s.lives)s.over=true;}
}
export function step(s: State,mask: number,target=500) {
 if(s.over)return;const pressed=mask&~s.previous;s.mask=mask;s.target=target;s.previous=mask;s.tick++;
 if(s.game==='honey')honeyTick(s,pressed);else if(s.game==='blocks')blocksTick(s,mask,pressed);else bricksTick(s,mask,pressed);
 if(s.tick>=MAX_TICKS){s.over=true;event(s,'complete');}
}
export function replay(state: State,ticks: number,inputs: number[][]) {
 const s=clone(state);let index=0,mask=s.mask,target=s.target;
 for(let t=0;t<ticks;t++){if(index<inputs.length&&inputs[index][0]===t){[,mask,target]=inputs[index++];}step(s,mask,target);}
 return s;
}
