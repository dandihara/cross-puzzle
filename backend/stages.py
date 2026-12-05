"""Versioned stage content and server-authoritative five-minute attempts."""
import json
import uuid
from datetime import date
from pathlib import Path

from fastapi import HTTPException, Request, Response
from pydantic import Field

from backend.catalog import fingerprint, validate_board
from backend.game import apply
from backend.models import Action, Items, Progress, Puzzle, ResponseModel, StrictModel, Word
from backend.stage_variety import answer_signature, choose_variant, load_variants, normalize

CATALOG = json.loads((Path(__file__).with_name('data')/'stage-catalog-v2.json').read_text('utf-8'))
STAGES = CATALOG['stages']
for stage in STAGES:
    validate_board(stage['words'], minimum=6)
VARIANTS = load_variants(CATALOG)


class StageProgress(Progress):
    timed_out: bool = False
    remaining_seconds: int = 300


class StageSummary(ResponseModel):
    id: int
    difficulty: str
    unlocked: bool
    cleared: bool
    best_score: int = 0
    stars: int = 0


class StageMap(ResponseModel):
    stages: list[StageSummary]
    current_attempt_id: str | None = None


class StageStart(StrictModel):
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    retry: bool = False
    previous_attempt_id: str | None = Field(default=None, max_length=80)


class StageAttempt(ResponseModel):
    id: str
    stage: int
    difficulty: str
    time_limit: int = 300
    total_stages: int = len(STAGES)
    puzzle: Puzzle
    progress: StageProgress


def refresh(row, now):
    state = StageProgress.model_validate(row['state'])
    if not state.completed:
        state.elapsed_seconds = min(300, max(0, int(now-state.started_at)))
        state.remaining_seconds = 300-state.elapsed_seconds
        state.timed_out = now-state.started_at >= 300
        if state.timed_out:
            state.last_correct = None
    row['state'] = state.model_dump()
    return state


def public_attempt(row, now):
    state = refresh(row, now)
    words = [Word(**{**word, 'length': len(word['answer'])}) for word in row['words']]
    return StageAttempt(id=row['id'], stage=row['stage'], difficulty=row['difficulty'],
                        puzzle=Puzzle(date=f"stage-{row['stage']}", sample=False, words=words), progress=state)


def register_stage_routes(app, transaction, rate, *, authenticated_rate=None):
    """transaction(request, callback(work, device_id)) reuses authenticated atomic storage."""
    base = '/api/games/crossword'

    def limit(request, category, maximum, window):
        if authenticated_rate is not None:
            authenticated_rate(request, category, maximum, window)
        else:
            device = transaction(request, lambda work, device: device, write=False)
            rate(request, category, maximum, window, device)

    def attribution(response):
        # Machine-readable credit travels with the data; no extra game screen/page.
        response.headers['Link'] = ('<https://krdict.korean.go.kr>; rel="author", '
            '<https://creativecommons.org/licenses/by-sa/2.0/kr/>; rel="license", '
            '<https://github.com/dandihara/cross-puzzle/tree/main/backend/data>; rel="describedby"')

    def progression(work, device):
        saved = work.get('stage_progression', device) or {'unlocked': 1, 'cleared': {}, 'current': None, 'active': {}}
        # A player who cleared the old final stage can immediately enter the expansion.
        saved['unlocked'] = max(saved['unlocked'], min(len(STAGES), max(map(int, saved['cleared']), default=0)+1))
        return saved

    def inventory(work, device, saved, fallback=None):
        if 'hint_items' in saved:
            return Items.model_validate(saved['hint_items'])
        # One-time adoption of existing stock, without scanning historical attempts.
        # Prefer the current attempt, otherwise the highest previously started stage.
        active = saved.get('active', {})
        anchor_id = saved.get('current') or (active[max(active, key=int)] if active else None)
        anchor = fallback if fallback and fallback['id'] == anchor_id else (
            work.get('stage_runs', anchor_id) if anchor_id else fallback)
        if anchor and anchor['device'] == device:
            return Items.model_validate(anchor['state'].get('items', {}))
        return Items()

    def present(work, device, saved, row, now):
        result = public_attempt(row, now)
        result.progress.items = inventory(work, device, saved, row)
        return result

    def owned(work, device, attempt_id):
        row = work.get('stage_runs', attempt_id)
        if not row or row['device'] != device:
            raise HTTPException(404, '도전 기록을 찾을 수 없어요.')
        return row

    def assignment(work, device, stage, saved, current):
        key = fingerprint([device, stage['id']])
        assigned = work.get('stage_assignments', key)
        history = saved.get('puzzle_history')
        if history is None:
            # One-time adoption of the latest retained snapshot for each old stage.
            # At most 60 point reads; never scan old runs or change their content.
            history = {}
            for number, run_id in saved.get('active', {}).items():
                old = current if current and current['id'] == run_id else work.get('stage_runs', run_id)
                if old and old['device'] == device:
                    history[number] = {'signature': answer_signature(old['words']),
                                       'answers': [normalize(w['answer']) for w in old['words']]}
            saved['puzzle_history'] = history
        if assigned is None:
            if current:
                # A retry after a catalog update keeps even pre-variation words.
                assigned = {k: current[k] for k in ('version', 'words')}
                assigned['variant_id'] = current.get('variant_id', 'legacy-'+fingerprint(current['words']))
            else:
                variant = choose_variant(VARIANTS, stage, device, history)
                assigned = {'version': VARIANTS['version'], 'variant_id': variant['id'],
                            'words': variant['words']}
            assigned.update(device=device, stage=stage['id'])
            work.set('stage_assignments', key, assigned)
        if assigned['device'] != device or assigned['stage'] != stage['id']:
            raise HTTPException(409, '문제 배정을 확인할 수 없어요.')
        history[str(stage['id'])] = {'signature': answer_signature(assigned['words']),
                                     'answers': [normalize(w['answer']) for w in assigned['words']]}
        return assigned

    @app.get(base+'/stages', response_model=StageMap)
    def stage_map(request: Request):
        def load(work, device):
            saved = progression(work, device)
            current_id = saved['current']
            current = work.get('stage_runs', current_id) if current_id else None
            return StageMap(current_attempt_id=current_id if current and current['device'] == device else None, stages=[StageSummary(
                id=s['id'], difficulty=s['difficulty'], unlocked=s['id'] <= saved['unlocked'],
                cleared=str(s['id']) in saved['cleared'], **saved['cleared'].get(str(s['id']), {})) for s in STAGES])
        return transaction(request, load, write=False)

    @app.post(base+'/stages/{stage_id}/attempts', response_model=StageAttempt)
    def start(stage_id: int, body: StageStart, request: Request, response: Response):
        attribution(response)
        if not 1 <= stage_id <= len(STAGES):
            raise HTTPException(404, '스테이지를 찾을 수 없어요.')
        limit(request, 'stage-start', 60, 60)
        now, new_id = app.state.clock(), str(uuid.uuid4())
        payload = fingerprint({'stage': stage_id, **body.model_dump()})
        def create(work, device):
            key = fingerprint([device, 'start', body.request_id])
            receipt = work.get('stage_actions', key)
            saved = progression(work, device)
            if receipt:
                if receipt['payload'] != payload:
                    raise HTTPException(409, '재시도 요청이 달라졌어요.')
                return present(work, device, saved, owned(work, device, receipt['attempt']), now)
            if stage_id > saved['unlocked']:
                raise HTTPException(403, '앞 스테이지를 먼저 클리어해 주세요.')
            active_id = saved['active'].get(str(stage_id))
            current = work.get('stage_runs', active_id) if active_id else None
            if current and current['device'] != device:
                raise HTTPException(404, '도전 기록을 찾을 수 없어요.')
            stock = inventory(work, device, saved, current)
            saved['hint_items'] = stock.model_dump()
            if active_id and not current:
                saved['active'].pop(str(stage_id), None)
                if saved['current'] == active_id:
                    saved['current'] = None
            if current:
                state = refresh(current, now)
                if body.retry:
                    if body.previous_attempt_id != active_id or not (state.timed_out or state.completed):
                        raise HTTPException(409, '현재 도전 결과를 먼저 확인해 주세요.')
                elif not state.completed:
                    saved['current'] = active_id
                    work.set('stage_progression', device, saved)
                    work.set('stage_actions', key, {'payload': payload, 'attempt': active_id})
                    return present(work, device, saved, current, now)
            elif body.retry:
                raise HTTPException(409, '재도전할 기록을 찾을 수 없어요.')
            stage = STAGES[stage_id-1]
            assigned = assignment(work, device, stage, saved, current)
            row = {'id': new_id, 'device': device, 'stage': stage_id, 'difficulty': stage['difficulty'],
                   'version': assigned['version'], 'variant_id': assigned['variant_id'], 'words': assigned['words'],
                   'state': StageProgress(started_at=now, items=stock).model_dump()}
            saved['active'][str(stage_id)] = new_id
            saved['current'] = new_id
            work.set('stage_runs', new_id, row)
            work.set('stage_progression', device, saved)
            work.set('stage_actions', key, {'payload': payload, 'attempt': new_id})
            return public_attempt(row, now)
        return transaction(request, create)

    @app.get(base+'/attempts/{attempt_id}', response_model=StageAttempt)
    def attempt(attempt_id: str, request: Request, response: Response):
        attribution(response)
        def load(work, device):
            return present(work, device, progression(work, device), owned(work, device, attempt_id), app.state.clock())
        return transaction(request, load, write=False)

    @app.put(base+'/attempts/{attempt_id}', response_model=StageProgress)
    def update(attempt_id: str, body: Action, request: Request):
        limit(request, 'stage-action', 600, 60)
        payload = fingerprint(body.model_dump())
        def mutate(work, device):
            now = app.state.clock()
            row = owned(work, device, attempt_id)
            saved = progression(work, device)
            had_stock = 'hint_items' in saved
            key = fingerprint([device, attempt_id, body.request_id])
            receipt = work.get('stage_actions', key)
            current = refresh(row, now)
            current.items = inventory(work, device, saved, row)
            if receipt:
                if receipt['payload'] != payload:
                    raise HTTPException(409, '재시도 요청 내용이 달라졌어요.')
                return current
            if saved['active'].get(str(row['stage'])) != attempt_id:
                raise HTTPException(409, '새 도전이 시작됐어요. 현재 기록을 불러와 주세요.')
            if current.revision != body.revision:
                raise HTTPException(409, '다른 화면의 진행을 다시 불러와 주세요.')
            if not current.timed_out:
                current = apply(current, body, date(2000,1,1), now, row['words'])
                current.xp_awarded = 0
                if current.completed:
                    # Legacy daily bonuses use ten minutes. Stages use five minutes.
                    current.score -= max(0, 600-current.elapsed_seconds)*10
                    current.score += max(0, 300-current.elapsed_seconds)*10
                    current.stars = 3 if current.elapsed_seconds <= 120 and not current.hints_used else (
                        2 if current.elapsed_seconds <= 240 and current.hints_used <= 2 else 1)
                    current.logs = current.logs[:-1]+['[클리어] 스테이지를 완성했어요!']
                    old = saved['cleared'].get(str(row['stage']), {})
                    saved['cleared'][str(row['stage'])] = {
                        'best_score': max(old.get('best_score', 0), current.score),
                        'stars': max(old.get('stars', 0), current.stars)}
                    saved['unlocked'] = max(saved['unlocked'], min(len(STAGES), row['stage']+1))
                    if saved['current'] == attempt_id:
                        saved['current'] = None
            # One account inventory is shared by every stage and retry. A transaction
            # includes both the decrement and receipt, so retries cannot spend twice.
            saved['hint_items'] = current.items.model_dump()
            if body.action in ('initial', 'letter', 'word') or current.completed or not had_stock:
                work.set('stage_progression', device, saved)
            current.revision += 1
            row['state'] = current.model_dump()
            refresh(row, now)
            work.set('stage_runs', attempt_id, row)
            work.set('stage_actions', key, {'payload': payload})
            return StageProgress.model_validate(row['state'])
        return transaction(request, mutate)


class SqlStageWork:
    """Small namespaced JSON adapter; never touches legacy daily progress rows."""
    def __init__(self, connection):
        self.connection = connection

    def get(self, bucket, key):
        row = self.connection.execute('SELECT value FROM stage_records WHERE bucket=? AND key=?', (bucket,key)).fetchone()
        return json.loads(row[0]) if row else None

    def set(self, bucket, key, value):
        self.connection.execute('INSERT INTO stage_records VALUES(?,?,?) ON CONFLICT(bucket,key) DO UPDATE SET value=excluded.value',
                                (bucket,key,json.dumps(value, ensure_ascii=False)))

    def delete(self, bucket, key):
        self.connection.execute('DELETE FROM stage_records WHERE bucket=? AND key=?', (bucket, key))
