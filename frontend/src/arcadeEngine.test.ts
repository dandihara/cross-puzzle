/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { initial, nextPiece, replay, step, course, VERSION, HONEY_VERSION, HONEY_TUNED_VERSION, HONEY_RECOVERY_VERSION, BRICKS_VERSION, type Kind } from './arcadeEngine';
import readyGoldens from '../../backend/tests/fixtures/arcade-ready-replays.json';
import legacyGoldens from '../../backend/tests/fixtures/arcade-v1-honey.json';

describe('authoritative arcade parity', () => {
  it('matches the Python server for sustained keyboard, touch and item inputs', () => {
    const cases: { state: ReturnType<typeof initial>; ticks: number; inputs: number[][] }[] = [];
    for(const version of [VERSION,HONEY_VERSION,HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION])for(const seed of [0,1,42,2147483648,4294967295]) {
      const state=initial('honey',seed,version),live=structuredClone(state),inputs:number[][]=[];
      for(let t=0;t<3000;t++){
        const turn=live.direction!==course(seed,live.steps,version);
        const mask=t%2||live.boost?0:turn?([HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION].includes(version)?64:96):32;
        inputs.push([t,mask,500]);step(live,mask);
      }
      cases.push({state,ticks:3000,inputs});
      expect(live.over).toBe(false);expect(live.steps).toBeGreaterThan(1000);
    }
    for (const game of ['honey','blocks','bricks'] as Kind[]) for (const seed of [1,42,4294967295]) {
      const inputs: number[][]=[];
      for(let t=0;t<250;t++) inputs.push([t,game==='honey'?(t%2?0:32):game==='blocks'?([0,1,2,4,8,16][(t*7)%6]):(t===0?128:t%37<18?1:2),(t*31)%1001]);
      cases.push({state:initial(game,seed),ticks:250,inputs});
    }
    const tuned=initial('honey',42,HONEY_TUNED_VERSION);tuned.steps=3;tuned.direction=1;
    cases.push({state:tuned,ticks:4,inputs:[[0,96,500],[1,0,500],[2,64,500]]});
    for(const x of [15,985,500]){const b=initial('bricks',42,BRICKS_VERSION);b.launched=true;b.balls=[[x,x===500?1228:800,x===15?-9:9,10]];cases.push({state:b,ticks:100,inputs:[]});}
    const edge=initial('bricks',42);edge.launched=true;edge.bricks=[[55,500,2,1],[500,100,1,2]];edge.balls=[[30,500,8,0]];cases.push({state:edge,ticks:10,inputs:[]});
    const boosted=initial('honey',42);boosted.steps=75;boosted.boost=15;boosted.boost_at=1;boosted.fuel=1;
    cases.push({state:boosted,ticks:100,inputs:[]});
    const bricks=initial('bricks',1);bricks.launched=true;bricks.balls=[[500,1200,0,10]];bricks.items=[[500,1230,'multi'],[500,1230,'wide']];
    cases.push({state:bricks,ticks:250,inputs:[]});
    const lastStage=initial('bricks',1);lastStage.stage=12;lastStage.launched=true;lastStage.bricks=[[500,500,1,1]];lastStage.balls=[[500,540,0,-10]];
    cases.push({state:lastStage,ticks:250,inputs:[]});
    const shrinking=initial('bricks',99);shrinking.width=136;shrinking.effect_until=10;shrinking.launched=true;shrinking.balls=[[50,800,3,-9]];
    cases.push({state:shrinking,ticks:250,inputs:[]});
    const side=initial('bricks',1);side.launched=true;side.bricks=[[500,500,2,1]];side.balls=[[445,500,8,0]];
    cases.push({state:side,ticks:10,inputs:[]});
    // A longer session is replayed without relying on a client score or frame rate.
    const marathon=initial('blocks',42);cases.push({state:marathon,ticks:15000,inputs:[]});
    const script='import json,sys; from backend.arcade_rules import replay; x=json.load(sys.stdin); print(json.dumps([replay(c["state"],c["ticks"],c["inputs"]) for c in x]))';
    const server=spawnSync('python',['-c',script],{cwd:'..',input:JSON.stringify(cases),encoding:'utf8'});
    expect(server.status,server.stderr).toBe(0);
    expect(cases.map(c=>replay(c.state,c.ticks,c.inputs))).toEqual(JSON.parse(server.stdout));
  });
  it('automatically climbs exactly fifteen stairs and protects the gauge',()=>{
    const s=initial('honey',1);s.steps=75;s.boost=15;s.boost_at=1;s.fuel=200;
    for(let i=0;i<57;i++)step(s,64);
    expect(s.steps).toBe(90);expect(s.boost).toBe(0);expect(s.fuel).toBe(200);expect(s.over).toBe(false);
  });
  it('refills a honey pot to full and caps gradual drain',()=>{
    const s=initial('honey',1,HONEY_VERSION);s.steps=23;s.direction=course(s.seed,23);s.fuel=100;
    step(s,32);expect(s.fuel).toBe(30000);
    s.steps=10000;step(s,0);expect(s.fuel).toBe(29935);
    const old=initial('honey',1,VERSION);old.steps=10000;step(old,0);expect(old.fuel).toBe(29975);
  });
  it('preserves captured v1 replays and cross-language courses including unsigned boundaries',()=>{
    for(const c of [...legacyGoldens,...readyGoldens])expect(replay(c.state as ReturnType<typeof initial>,c.ticks,c.inputs)).toEqual(c.expected);
    const cases=[0,1,42,2950641116,4294967295].flatMap(seed=>[VERSION,HONEY_VERSION].map(version=>({seed,version})));
    const script='import json,sys; from backend.arcade_rules import course; x=json.load(sys.stdin); print(json.dumps([[course(c["seed"],i,c["version"]) for i in range(1000)] for c in x]))';
    const server=spawnSync('python',['-c',script],{cwd:'..',input:JSON.stringify(cases),encoding:'utf8'});
    expect(server.status,server.stderr).toBe(0);
    expect(cases.map(c=>Array.from({length:1000},(_,i)=>course(c.seed,i,c.version)))).toEqual(JSON.parse(server.stdout));
  });
  it('clears a completed row and scores the actual clear',()=>{
    const s=initial('blocks',1);s.board.fill(1,170,178);s.piece=[[0,0],[1,0],[0,1],[1,1]];s.px=8;s.py=16;
    step(s,16);expect(s.lines).toBe(1);expect(s.score).toBe(100);expect(s.board.length).toBe(180);
  });
  it('only loses a life after every ball is gone and bounds multiball',()=>{
    const s=initial('bricks',1);s.launched=true;s.balls=[[500,1380,1,10],[300,500,1,-9]];
    step(s,0);expect(s.lives).toBe(3);expect(s.balls).toHaveLength(1);
    s.items=[[500,1230,'multi'],[500,1230,'multi'],[500,1230,'multi']];step(s,0);expect(s.balls).toHaveLength(5);
    s.balls=[[500,1380,1,10]];step(s,0);expect(s.lives).toBe(2);expect(s.launched).toBe(false);
  });
  it('next preview never consumes the real bag and agrees with the next spawn',()=>{
    const s=initial('blocks',42),before=JSON.stringify(s),next=nextPiece(s);
    expect(JSON.stringify(s)).toBe(before);step(s,16);expect(s.piece).toEqual(next.piece);expect(s.color).toBe(next.color);
  });
  it('completes the last brick stage and restores a contracted paddle on expiry',()=>{
    const s=initial('bricks',1);s.stage=12;s.launched=true;s.bricks=[[500,500,1,1]];s.balls=[[500,540,0,-10]];
    step(s,0);step(s,0);expect(s.over).toBe(true);expect(s.won).toBe(true);expect(s.stage).toBe(13);
    const t=initial('bricks',1);t.width=136;t.effect_until=1;step(t,0);expect(t.width).toBe(170);
  });
  it('reflects the horizontal velocity on a side hit',()=>{
    const s=initial('bricks',1);s.launched=true;s.bricks=[[500,500,2,1]];s.balls=[[445,500,8,0]];
    step(s,0);expect(s.balls[0][2]).toBe(-8);expect(s.bricks[0][2]).toBe(1);
  });
});
