"""Authenticated new-game runs. Short replay chunks keep verification bounded.

Only server-computed states/scores enter the per-game/input/week leaderboard.
Replay validates rules, not human input or bot resistance.
"""
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import Field

from backend.models import StrictModel
from backend import arcade_rules as rules

Game = Literal['honey', 'blocks', 'bricks']
Mode = Literal['keyboard', 'touch']
RulesVersion = Literal['arcade-v1', 'honey-v2', 'honey-v3', 'honey-v4', 'bricks-v2']


class ArcadeStart(StrictModel):
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    input_mode: Mode
    ranked: bool = False
    stage: int = Field(default=1, ge=1, le=12)
    rules_version: RulesVersion | None = None


class ArcadeChunk(StrictModel):
    sequence: int = Field(ge=0)
    ticks: int = Field(ge=0, le=250)
    inputs: list[tuple[int, int, int]] = Field(default_factory=list, max_length=250)
    finish: bool = False


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def week(now):
    day = datetime.fromtimestamp(now, timezone(timedelta(hours=9))).date()
    return (day-timedelta(days=day.weekday())).isoformat()


def register_arcade_routes(app, transaction, limit, load_profile):
    base = '/api/arcade/{game}'

    def key(device, game):
        return digest([device,game])

    def public(row):
        return {k: row[k] for k in ('id','week','version','input_mode','ranked','sequence','state','ended')}

    def save(work,row):
        # Firestore forbids nested arrays. The simulation snapshot is a JSON string,
        # while indexed ownership/version metadata stays in ordinary map fields.
        work.set('arcade_runs',row['id'],{**row,'state':json.dumps(row['state'],separators=(',',':'))})

    def owned(work, device, game, run_id):
        row = work.get('arcade_runs',run_id)
        if row and isinstance(row['state'],str):
            row['state'] = json.loads(row['state'])
        if not row or row['owner'] != device or row['state']['game'] != game:
            raise HTTPException(404,'도전을 찾을 수 없어요.')
        return row

    @app.get(base + '/summary')
    def summary(game: Game, request: Request):
        def read(work,device):
            return work.get('arcade_profiles',key(device,game)) or {'unlocked':1,'best':0,'album':[]}
        return transaction(request,read,write=False)

    @app.get(base + '/leaders')
    def leaders(game: Game, request: Request, input_mode: Mode = 'keyboard',
                rules_version: RulesVersion | None = None):
        version = rules_version or rules.VERSION
        if not rules.supports_version(game, version):
            raise HTTPException(422, '게임 규칙을 다시 확인해 주세요.')
        def read(work,device):
            current = week(app.state.clock())
            board = work.get('arcade_leaders',digest([game,current,input_mode,version])) or {'entries':[]}
            own = work.get('arcade_bests',digest([device,game,current,input_mode,version]))
            entries = []
            for i,entry in enumerate(board['entries']):
                rank = next(j+1 for j,e in enumerate(board['entries']) if e['score'] == entry['score'])
                entries.append({'rank':rank,'nickname':entry['nickname'],'score':entry['score'],'mine':entry['owner']==device})
            return {'week':current,'input_mode':input_mode,'version':version,'entries':entries,'best':own['score'] if own else None}
        return transaction(request,read,write=False)

    @app.post(base + '/runs')
    def start(game: Game, body: ArcadeStart, request: Request):
        # Missing negotiation means legacy JS, not implicit adoption of new physics.
        version = body.rules_version or rules.VERSION
        if not rules.supports_version(game, version):
            raise HTTPException(422, '게임 규칙을 다시 확인해 주세요.')
        limit(request,'arcade-start',60,3600)
        profile = load_profile(request)
        def create(work,device):
            receipt_key = digest([device,game,body.request_id])
            receipt = work.get('arcade_creates',receipt_key)
            payload = body.model_dump(exclude_none=True)
            if payload.get('rules_version') == rules.VERSION:
                payload.pop('rules_version')
            fingerprint = digest(payload)
            if receipt:
                if receipt['fingerprint'] != fingerprint:
                    raise HTTPException(409,'같은 요청의 내용이 달라졌어요.')
                return public(owned(work,device,game,receipt['run']))
            saved = work.get('arcade_profiles',key(device,game)) or {'unlocked':1}
            if body.stage != 1 and (game != 'bricks' or body.ranked or body.stage > saved['unlocked']):
                raise HTTPException(409,'먼저 앞 스테이지를 완료해 주세요.')
            now = app.state.clock()
            current = week(now)
            seed = int(digest([game,current,version])[:8],16)
            if not body.ranked:
                seed = int(digest([body.request_id,game])[:8],16)
            state = rules.initial(game,seed,version)
            if game == 'bricks' and body.stage > 1:
                state['stage'] = body.stage
                rules.stage(state)
            row = {'id':str(uuid.uuid4()),'owner':device,'nickname':profile.nickname,'week':current,
                   'version':version,'input_mode':body.input_mode,'ranked':body.ranked,
                   'sequence':0,'state':state,'ended':False,'started':now,'last_receipt':None}
            save(work,row)
            work.set('arcade_creates',receipt_key,{'run':row['id'],'fingerprint':fingerprint})
            return public(row)
        return transaction(request,create)

    @app.get(base + '/runs/{run_id}')
    def get_run(game: Game, run_id: str, request: Request):
        return transaction(request,lambda work,device:public(owned(work,device,game,run_id)),write=False)

    @app.post(base + '/runs/{run_id}/chunks')
    def chunk(game: Game, run_id: str, body: ArcadeChunk, request: Request):
        limit(request,'arcade-chunk',120,60)
        fingerprint = digest(body.model_dump())
        last = -1
        for t,mask,target in body.inputs:
            if not last < t < body.ticks or not 0 <= mask <= 255 or not 0 <= target <= 1000:
                raise HTTPException(422,'입력 기록을 확인할 수 없어요.')
            last = t
        def update(work,device):
            row = owned(work,device,game,run_id)
            if body.sequence == row['sequence']-1 and row['last_receipt'] == fingerprint:
                return public(row)
            if row['ended'] or not rules.supports_version(game, row['version']) or body.sequence != row['sequence']:
                raise HTTPException(409,'도전 상태가 바뀌었어요. 다시 불러와 주세요.')
            now = app.state.clock()
            if now-row['started'] > 3600:
                raise HTTPException(410,'도전 시간이 지났어요. 다시 시작해 주세요.')
            if (row['state']['tick']+body.ticks)/50 > now-row['started']+3:
                raise HTTPException(409,'기록 시간을 확인하고 있어요. 잠시 후 다시 시도해 주세요.')
            if row['ranked'] and now-row['started']-(row['state']['tick']+body.ticks)/50 > 8:
                raise HTTPException(410,'주간 도전이 오래 중단되어 순위에 반영할 수 없어요. 새 도전을 시작해 주세요.')
            state = rules.replay(row['state'],body.ticks,body.inputs,row['version'])
            row['state'],row['ended'] = state, bool(body.finish or state['over'])
            row['sequence'] += 1
            row['last_receipt'] = fingerprint
            if row['ended']:
                saved = work.get('arcade_profiles',key(device,game)) or {'unlocked':1,'best':0,'album':[]}
                saved['best'] = max(saved['best'],state['score'])
                saved['unlocked'] = max(saved['unlocked'],min(12,state['stage']))
                metric = state['steps'] if game == 'honey' else state['lines'] if game == 'blocks' else state['stage']-1
                goals = [24,75,150,300,600,1000] if game == 'honey' else [1,5,10,20,40,80] if game == 'blocks' else [1,2,4,6,9,12]
                saved['album'] = sorted(set(saved['album']) | {i for i,goal in enumerate(goals) if metric >= goal})
                work.set('arcade_profiles',key(device,game),saved)
                if row['ranked']:
                    board_key = digest([game,row['week'],row['input_mode'],row['version']])
                    best_key = digest([device,game,row['week'],row['input_mode'],row['version']])
                    board = work.get('arcade_leaders',board_key) or {'entries':[]}
                    best = work.get('arcade_bests',best_key)
                    if best is None or state['score'] > best['score']:
                        entry = {'owner':device,'nickname':row['nickname'],'score':state['score'],'at':now}
                        work.set('arcade_bests',best_key,entry)
                        entries = [e for e in board['entries'] if e['owner'] != device]+[entry]
                        board['entries'] = sorted(entries,key=lambda e:(-e['score'],e['at']))[:20]
                        work.set('arcade_leaders',board_key,board)
            save(work,row)
            return public(row)
        return transaction(request,update)
