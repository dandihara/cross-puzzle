import { SPRITES } from './arcadeSprites';
import { course, fits, type State, type Kind } from './arcadeEngine';
const files: Record<string,string> = {
 bear:'bear-actions-v1',forest:'forest-background-v1',wood:'forest-items-v1',blocks:'block-materials-fx-v1',paddle:'paddle-items-v1',
};
const versionedCourse=course as (seed:number,step:number,version?:string)=>number;
export async function loadArt(kind: Kind) {
 const keys=kind==='honey'?['bear','forest','wood']:kind==='blocks'?['blocks']:['paddle','blocks'];
 const result: Record<string,HTMLImageElement>={};
 await Promise.all(keys.map(async key=>{
  const im=new Image();im.src='/assets/arcade/'+files[key]+'.png';
  await im.decode();result[key]=im;
 }));return result;
}
export function paint(canvas: HTMLCanvasElement,s: State,art: Record<string,HTMLImageElement>,reduced: boolean) {
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const dpr=Math.min(2,window.devicePixelRatio||1),w=600,h=840;
 if(canvas.width!==w*dpr||canvas.height!==h*dpr){canvas.width=w*dpr;canvas.height=h*dpr;}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const sprite=(key: string,index: number,x: number,y: number,width: number,height: number,flip=false,alpha=1)=>{
  const im=art[key],r=SPRITES[files[key]]?.[index];if(!im||!r)return;
  ctx.save();ctx.globalAlpha=alpha;
  if(flip){ctx.translate(x+width,y);ctx.scale(-1,1);x=0;y=0;}
  ctx.drawImage(im,r[0],r[1],r[2],r[3],x,y,width,height);ctx.restore();
 };
 ctx.fillStyle='#f5fcff';ctx.fillRect(0,0,w,h);
 if(s.game==='honey'){
  if(art.forest)ctx.drawImage(art.forest,0,0,w,h);
  const positions=[0];for(let i=0;i<s.steps+12;i++)positions.push(positions[i]+versionedCourse(s.seed,i,s.rules_version??'arcade-v1'));
  for(let i=Math.max(0,s.steps-3);i<s.steps+11;i++){
   const x=300+(positions[i]-positions[s.steps])*73,y=640-(i-s.steps)*72;
   sprite('wood',i%4,x-72,y,144,61);
  }
  // Draw pickups after every stair, anchored by their bottom centre to the tread.
  for(let i=s.steps+1;i<s.steps+11;i++){
   const x=300+(positions[i]-positions[s.steps])*73,y=640-(i-s.steps)*72;
   if(i%24===0)sprite('wood',4,x-23,y-46,46,46);
   else if(i%100===75)sprite('wood',5,x-26,y-38,52,38);
  }
  const age=s.tick-s.event_tick,hop=!reduced&&s.event==='step'&&age<5?Math.sin(age/5*Math.PI)*15:0;
  let frame=s.over?6:s.boost?4:s.event==='step'&&age<5?2+s.steps%2:0;
  const r=SPRITES[files.bear][frame],bh=142,bw=bh*r[2]/r[3];
  sprite('bear',frame,300-bw/2,640-bh-hop,bw,bh,s.direction<0);
  if(s.boost)sprite('wood',9,256,615,90,60);
  if(s.event==='honey'&&age<15)sprite('wood',11,270,530,65,50);
 }else if(s.game==='blocks'){
  const size=44,ox=80,oy=24;
  ctx.fillStyle='#dff4ff';ctx.fillRect(ox-8,oy-8,size*10+16,size*18+16);
  for(let y=0;y<18;y++)for(let x=0;x<10;x++){
   ctx.strokeStyle='#c6e8f8';ctx.lineWidth=1;ctx.strokeRect(ox+x*size,oy+y*size,size,size);
   const value=s.board[y*10+x];if(value)sprite('blocks',value-1,ox+x*size+1,oy+y*size+1,size-2,size-2);
  }
  if(!s.over){
   let ghost=s.py;while(fits(s,s.piece,s.px,ghost+1))ghost++;
   for(const [x,y]of s.piece){
    sprite('blocks',7,ox+(s.px+x)*size+2,oy+(ghost+y)*size+2,size-4,size-4,false,.5);
    sprite('blocks',s.color-1,ox+(s.px+x)*size+1,oy+(s.py+y)*size+1,size-2,size-2);
   }
  }
  const age=s.tick-s.event_tick;
  if(s.event==='clear'&&age<10){const f=reduced?11:8+Math.min(3,Math.floor(age/3));for(let x=0;x<5;x++)sprite('blocks',f,ox+x*76,oy+15*size,76,76);}
 }else{
  ctx.fillStyle='#e5f7ff';ctx.fillRect(10,12,580,814);
  ctx.strokeStyle='#a4dbf3';ctx.lineWidth=3;ctx.strokeRect(10,12,580,814);
  // Physics uses 1000x1400; map the complete world into the visible inner frame.
  ctx.save();ctx.beginPath();ctx.rect(10,12,580,814);ctx.clip();
  ctx.translate(10,12);ctx.scale(580/1000,814/1400);
  const sc=1;
  for(const [x,y,hp]of s.bricks)if(hp)sprite('paddle',hp>1?11:10,(x-40)*sc,(y-18)*sc,80*sc,36*sc);
  for(const [x,y,kind]of s.items)sprite('paddle',kind==='multi'?4:kind==='wide'?5:6,(x-25)*sc,(y-25)*sc,50*sc,50*sc);
  sprite('paddle',s.width>170?1:s.width<170?2:0,(s.paddle-s.width/2)*sc,1250*sc,s.width*sc,33*sc);
  const balls=s.launched?s.balls:[[s.paddle,1215,0,0]];
  for(const b of balls)sprite('paddle',3,(b[0]-14)*sc,(b[1]-14)*sc,28*sc,28*sc);
  const age=s.tick-s.event_tick;
  if(s.event==='pop'&&!reduced&&age<6){const ball=s.balls[0];if(ball)sprite('blocks',9,(ball[0]-40)*sc,(ball[1]-40)*sc,80*sc,80*sc);}
  ctx.restore();
 }
}
