import { describe,it,expect } from 'vitest';
import { paint } from './arcadeCanvas';
import { initial } from './arcadeEngine';
import { SPRITES } from './arcadeSprites';

function recorder(){
 const calls:{name:string;args:any[]}[]=[];
 const ctx=new Proxy({}, {get:(_,name)=> (...args:any[])=>calls.push({name:String(name),args}),set:()=>true});
 const canvas={width:600,height:840,getContext:()=>ctx} as unknown as HTMLCanvasElement;
 return {canvas,calls};
}
describe('arcade drawing coordinates',()=>{
 it('maps and clips the complete bricks world inside the drawn frame',()=>{
  const {canvas,calls}=recorder();const state=initial('bricks',1);
  state.launched=true;state.balls=[[14,35,0,0],[986,1369,0,0]];
  const saved=(globalThis as any).window;(globalThis as any).window={devicePixelRatio:1};
  try{paint(canvas,state,{paddle:{} as HTMLImageElement,blocks:{} as HTMLImageElement},true);}finally{(globalThis as any).window=saved;}
  expect(calls.find(c=>c.name==='rect')?.args).toEqual([10,12,580,814]);
  expect(calls.some(c=>c.name==='clip')).toBe(true);
  expect(calls.find(c=>c.name==='translate')?.args).toEqual([10,12]);
  expect(calls.find(c=>c.name==='scale')?.args).toEqual([.58,814/1400]);
 });
 it('draws the honey pickup after the stair pass with its bottom on the tread',()=>{
  const {canvas,calls}=recorder();const state=initial('honey',1);state.steps=22;
  const wood={} as HTMLImageElement,bear={} as HTMLImageElement;
  const saved=(globalThis as any).window;(globalThis as any).window={devicePixelRatio:1};
  try{paint(canvas,state,{wood,bear},true);}finally{(globalThis as any).window=saved;}
  const draws=calls.filter(c=>c.name==='drawImage'&&c.args[0]===wood);
  const pickup=draws.findIndex(c=>c.args.slice(1,5).every((n:number,i:number)=>n===SPRITES['forest-items-v1'][4][i]));
  expect(pickup).toBeGreaterThan(5);
  expect(draws[pickup].args[6]+draws[pickup].args[8]).toBe(640-2*72);
  expect(draws.slice(pickup+1)).toHaveLength(0);
 });
});
