import json
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from backend import arcade_rules as rules
from backend.tests.test_board_rooms import world, stored_record, ok


def start(player,game='honey',**extra):
    return ok(player.post('/api/arcade/'+game+'/runs',json={
        'request_id':str(uuid.uuid4()),'input_mode':'keyboard','ranked':True,**extra}))


def send(player,row,**extra):
    body={'sequence':row['sequence'],'ticks':2,'inputs':[[0,32,500],[1,0,500]],'finish':True,**extra}
    return player.post('/api/arcade/'+row['state']['game']+'/runs/'+row['id']+'/chunks',json=body)


def test_replay_submission_is_authoritative_idempotent_and_private(world):
    app,clock,player=world
    a,b=player(),player()
    row=start(a)
    result=ok(send(a,row))
    assert result['state']['score']==10 and result['ended']
    assert ok(send(a,row))==result
    board=ok(a.get('/api/arcade/honey/leaders'))
    assert board['best']==10 and len(board['entries'])==1
    assert 'owner' not in json.dumps(board)
    assert b.get('/api/arcade/honey/runs/'+row['id']).status_code==404
    assert send(a,row,inputs=[[0,64,500]]).status_code==409
    assert send(a,row,score=999999).status_code==422


def test_keyboard_touch_and_weekly_rules_are_separate(world):
    app,clock,player=world
    a=player()
    first=start(a)
    second=start(a,input_mode='touch')
    assert first['state']['seed']==second['state']['seed']
    ok(send(a,first))
    assert not ok(a.get('/api/arcade/honey/leaders?input_mode=touch'))['entries']
    clock.now+=7*86400
    assert not ok(a.get('/api/arcade/honey/leaders'))['entries']
    assert ok(a.get('/api/arcade/honey/summary'))['best']==10


def test_bad_logs_speedups_and_locked_stage_are_rejected(world):
    app,clock,player=world
    a=player();row=start(a)
    assert send(a,row,inputs=[[1,32,500],[0,0,500]]).status_code==422
    assert send(a,row,inputs=[[0,256,500]]).status_code==422
    assert send(a,row,inputs=[[0,32,1001]]).status_code==422
    assert send(a,row,ticks=250,inputs=[]).status_code==409
    assert a.post('/api/arcade/bricks/runs',json={'request_id':str(uuid.uuid4()),'input_mode':'keyboard','stage':2}).status_code==409


def test_three_games_store_firestore_safe_snapshots_and_bounded_replay(world):
    app,clock,player=world
    a=player()
    for game in rules.GAMES:
        row=start(a,game)
        raw=stored_record(app,'arcade_runs',row['id'])
        assert isinstance(raw['state'],str)
        clock.now+=5
        response=ok(send(a,row,ticks=250,inputs=[],finish=False))
        assert response['sequence']==1
        assert response['state']==rules.replay(row['state'],250,[])


def test_same_request_is_atomic_under_concurrent_delivery(world):
    app,clock,player=world
    a=player();row=start(a)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:send(a,row),range(2)))
    assert all(r.status_code==200 for r in results)
    assert len(ok(a.get('/api/arcade/honey/leaders'))['entries'])==1


def test_honey_items_and_slow_growth_are_deterministic():
    s=rules.initial('honey',42);s.update(steps=75,boost=15,boost_at=1,fuel=200)
    for _ in range(57):rules.step(s,64)
    assert (s['steps'],s['boost'],s['fuel'],s['over'])==(90,0,200,False)


def test_start_retry_weekend_finish_and_no_idle_ranking_points(world):
    app,clock,player=world
    a=player();body={'request_id':str(uuid.uuid4()),'input_mode':'keyboard','ranked':True}
    first=ok(a.post('/api/arcade/honey/runs',json=body))
    assert ok(a.post('/api/arcade/honey/runs',json=body))['id']==first['id']
    result=ok(send(a,first,inputs=[],ticks=100))
    assert result['state']['score']==0
    assert ok(a.get('/api/arcade/honey/summary'))['album']==[]


def test_long_interruption_is_explicit_and_practice_may_pause(world):
    app,clock,player=world
    a=player();official=start(a);practice=start(a,ranked=False)
    clock.now+=20
    assert send(a,official).status_code==410
    assert send(a,practice).status_code==200


def test_stage_unlock_and_album_are_earned_from_server_state(world):
    app,clock,player=world
    a=player();row=start(a,'bricks',ranked=False)
    def near_clear(raw):
        s=json.loads(raw['state']);s.update(launched=True,bricks=[[500,500,1,1]],balls=[[500,540,0,-10]])
        raw['state']=json.dumps(s)
    stored_record(app,'arcade_runs',row['id'],near_clear)
    ended=ok(send(a,row,inputs=[]))
    assert ended['state']['stage']==2
    summary=ok(a.get('/api/arcade/bricks/summary'))
    assert summary['unlocked']==2 and summary['album']==[0]
    assert start(a,'bricks',ranked=False,stage=2)['state']['stage']==2
