import json
import uuid
from itertools import groupby
from pathlib import Path

from backend import arcade_rules as r
from backend.arcade_api import digest
from backend.tests.test_arcade import start, send
from backend.tests.test_board_rooms import world, ok, stored_record


def test_v1_golden_replays_and_drain():
    cases = json.loads((Path(__file__).parent/'fixtures/arcade-v1-honey.json').read_text())
    for case in cases:
        assert r.replay(case['state'], case['ticks'], case['inputs']) == case['expected']
    for version, base in [(r.VERSION,20),(r.HONEY_VERSION,60)]:
        for steps in (0,200,1000,10000):
            s=r.initial('honey',42,version);s['steps']=steps
            r.step(s,0)
            assert s['fuel']==30000-base-min(5,steps//200)
        s=r.initial('honey',42,version)
        for _ in range(30000//base):r.step(s,0)
        assert s['over'] and s['fuel']==0


def test_new_courses_bounded_varied_and_playable():
    for seed in [0,1,42,2950641116,4294967295,*range(32)]:
        course=[r.course(seed,i) for i in range(1000)]
        assert max(len(list(g)) for _,g in groupby(course))<=4
        assert len(set(tuple(course[i:i+8]) for i in range(3,995,8)))>=8
        assert all(sum(course[i:i+8])==0 for i in range(3,995,8))
        state=r.initial('honey',seed,r.HONEY_VERSION)
        for tick in range(3000):
            mask=0 if tick%2 or state['boost'] else 32|(64 if state['direction']!=r.course(seed,state['steps']) else 0)
            r.step(state,mask)
        assert not state['over'] and state['steps']>1000 and state['honey']>30


def test_legacy_creation_receipt_pending_and_versioned_leaders(world):
    app,clock,player=world;a=player()
    body={'request_id':str(uuid.uuid4()),'input_mode':'keyboard','ranked':True}
    legacy=ok(a.post('/api/arcade/honey/runs',json=body))
    assert legacy['version']==r.VERSION and 'rules_version' not in legacy['state']
    # This is exactly the old server's four-field receipt, captured before the new model field.
    me=ok(a.get('/api/me'))['device_id']
    receipt=stored_record(app,'arcade_creates',digest([me,'honey',body['request_id']]))
    assert receipt['fingerprint']==digest({**body,'stage':1})
    assert ok(a.post('/api/arcade/honey/runs',json={**body,'rules_version':r.VERSION}))==legacy
    first=ok(send(a,legacy,finish=False))
    assert first['state']['fuel']==29960
    assert ok(send(a,legacy,finish=False))==first
    ended=ok(send(a,first,inputs=[],ticks=0))
    assert ok(send(a,first,inputs=[],ticks=0))==ended
    new=start(a,rules_version=r.HONEY_VERSION)
    touch=start(a,rules_version=r.HONEY_VERSION,input_mode='touch')
    assert new['state']['seed']==touch['state']['seed']!=legacy['state']['seed']
    result=ok(send(a,new))
    assert result['state']['fuel']==29880 and result['version']==r.HONEY_VERSION
    assert ok(send(a,new))==result
    old_board=ok(a.get('/api/arcade/honey/leaders'))
    new_board=ok(a.get('/api/arcade/honey/leaders?rules_version=honey-v2'))
    assert old_board['version']==r.VERSION and old_board['best']==10
    assert new_board['version']==r.HONEY_VERSION and new_board['best']==10
    assert len(old_board['entries'])==len(new_board['entries'])==1
    assert ok(a.get('/api/arcade/honey/summary'))['best']==10
    assert ok(a.get('/api/arcade/honey/runs/'+legacy['id']))==ended
    for game in ('blocks','bricks'):
        assert a.post('/api/arcade/'+game+'/runs',json={**body,'request_id':str(uuid.uuid4()),'rules_version':r.HONEY_VERSION}).status_code==422
        assert a.get('/api/arcade/'+game+'/leaders?rules_version=honey-v2').status_code==422
        assert start(a,game)['version']==r.VERSION
