import json
from pathlib import Path
import pytest
from backend import arcade_rules as r
from backend.tests.test_arcade import start,send
from backend.tests.test_board_rooms import world,ok


def test_ready_replays_remain_exact():
    for c in json.loads((Path(__file__).parent/'fixtures/arcade-ready-replays.json').read_text()):
        assert r.replay(c['state'],c['ticks'],c['inputs'])==c['expected']


def test_honey_single_turn_climb_and_gauge():
    for mask in [64,96]:
        s=r.initial('honey',42,r.HONEY_TUNED_VERSION);s.update(steps=3,direction=1)
        r.step(s,mask)
        assert not s['over'] and s['steps']==4 and s['score']==10 and s['fuel']==29910
        r.step(s,mask)
        assert s['steps']==4
    wrong=r.initial('honey',42,r.HONEY_TUNED_VERSION);r.step(wrong,64)
    assert wrong['over'] and wrong['steps']==0
    for version,base in [(r.VERSION,20),(r.HONEY_VERSION,60),(r.HONEY_TUNED_VERSION,90)]:
        s=r.initial('honey',42,version);s['steps']=1000;r.step(s,0)
        assert s['fuel']==30000-base-5
    old=r.initial('honey',42,r.HONEY_VERSION);old.update(steps=3,direction=1);r.step(old,64)
    assert old['steps']==3 and not old['over']
    for version,drain in [(r.HONEY_VERSION,60),(r.HONEY_TUNED_VERSION,90)]:
        idle=r.replay(r.initial('honey',42,version),100,[])
        assert idle['fuel']==30000-100*drain


def test_bricks_speed_and_collision_substeps():
    for version,delta in [(r.VERSION,4),(r.BRICKS_VERSION,8)]:
        s=r.initial('bricks',42,version);s.update(launched=True,balls=[[500,800,4,-10]])
        r.step(s,0);assert s['balls'][0][:2]==[500+delta,800-delta*5//2]
    for x,vx in [(15,-9),(985,9)]:
        s=r.initial('bricks',42);s.update(launched=True,balls=[[x,800,vx,0]])
        r.step(s,0);assert 14<=s['balls'][0][0]<=986 and s['balls'][0][2]==-vx
    s=r.initial('bricks',42);s.update(launched=True,balls=[[500,1228,0,10]])
    r.step(s,0);assert s['balls'][0][3]<0 and s['lives']==3
    s=r.initial('bricks',42);s.update(launched=True,balls=[[500,40,0,-10]])
    r.step(s,0);assert s['balls'][0][1]>=35 and s['balls'][0][3]>0
    s=r.initial('bricks',42);s.update(launched=True,bricks=[[500,500,2,1]],balls=[[500,539,0,-10]])
    r.step(s,0);assert s['score']==10 and s['bricks'][0][2]==1 and s['balls'][0][3]>0
    edge=r.initial('bricks',42);edge.update(launched=True,bricks=[[55,500,2,1],[500,100,1,2]],balls=[[30,500,8,0]])
    r.step(edge,0);assert 14<=edge['balls'][0][0]<=986
    s=r.initial('bricks',42);s.update(launched=True,balls=[[500,1365,0,10]])
    r.step(s,0);assert s['lives']==2 and not s['launched']


def test_bricks_launch_reflection_and_multiball_keep_double_motion():
    for version,count in [(r.VERSION,1),(r.BRICKS_VERSION,2)]:
        s=r.initial('bricks',42,version)
        r.step(s,128);assert s['balls']==[[500,1215,4,-10]]
        r.step(s,0);assert s['balls']==[[500+4*count,1215-10*count,4,-10]]
        s.update(balls=[[500,1228,0,10]])
        r.step(s,0)
        assert s['balls'][0]==[500+2*(count-1),1234-11*(count-1),2,-11]
        s.update(balls=[[500,800,4,-10]])
        r.power(s,'multi')
        before=[b[:] for b in s['balls']]
        r.step(s,0)
        assert len(s['balls'])==3 and s['lives']==3
        for b,old in zip(s['balls'],before):
            assert b[:2]==[old[0]+old[2]*count,old[1]+old[3]*count]


def test_tuned_api_and_legacy_pool_retention(world):
    _,_,player=world;a=player()
    for game,version in [('honey',r.HONEY_VERSION),('honey',r.HONEY_TUNED_VERSION),('honey',r.HONEY_RECOVERY_VERSION),('bricks',r.VERSION),('bricks',r.BRICKS_VERSION)]:
        row=start(a,game,rules_version=version)
        result=ok(send(a,row))
        assert ok(send(a,row))==result
        board=ok(a.get('/api/arcade/'+game+'/leaders',params={'rules_version':version}))
        assert len(board['entries'])==1
        assert ok(a.get('/api/arcade/'+game+'/runs/'+row['id']))==result
    assert ok(a.get('/api/arcade/honey/leaders'))['entries']==[]
