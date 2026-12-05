import os
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from backend.catalog import validate_board
from backend.main import create_app
from backend.stages import CATALOG, STAGES

ORIGIN = 'http://testserver'
BASE = '/api/games/crossword'


@pytest.fixture(params=['sqlite', 'firestore_memory', 'firestore'])
def stage_client(request, tmp_path):
    database = None
    if request.param == 'firestore':
        if not os.getenv('FIRESTORE_EMULATOR_HOST'):
            pytest.skip('Requires the isolated Firestore emulator')
        from google.auth.credentials import AnonymousCredentials
        from google.cloud import firestore

        from backend.firestore_app import create_app as firestore_app
        from backend.firestore_store import FirestoreStore
        database = firestore.Client(project='demo-cross-puzzle', credentials=AnonymousCredentials())
        app = firestore_app(FirestoreStore(database, 'cross_puzzle_test_'+uuid.uuid4().hex), ORIGIN)
    elif request.param == 'firestore_memory':
        from backend.firestore_app import create_app as firestore_app
        from backend.tests.test_board_rooms_firestore_contract import MemoryStore
        app = firestore_app(MemoryStore(), ORIGIN)
    else:
        app = create_app(tmp_path/'stages.sqlite3', ORIGIN)
    clock = [1000.0]
    app.state.clock = lambda: clock[0]
    with TestClient(app, headers={'origin': ORIGIN}) as client:
        client.post('/api/devices', json={}).raise_for_status()
        yield client, clock
    if database:
        database.close()


def start(client, stage=1, **extra):
    response = client.post(f'{BASE}/stages/{stage}/attempts', json={'request_id': str(uuid.uuid4()), **extra})
    response.raise_for_status()
    return response.json()


def submit(client, run, word, guess=None, **extra):
    return client.put(f"{BASE}/attempts/{run['id']}", json={
        'request_id': str(uuid.uuid4()), 'revision': run['progress']['revision'],
        'action': 'submit', 'word_id': word['id'], 'guess': guess or word['answer'], **extra})


def words(client, run):
    return stored(client, 'stage_runs', run['id'])['words']


def test_stage_content_is_graded_connected_varied_and_has_long_words():
    assert len(STAGES) == 60
    import json
    from pathlib import Path
    original = json.loads((Path(__file__).resolve().parents[1]/'data/stage-catalog-v1.json').read_text('utf-8'))
    assert STAGES[:30] == original['stages']
    seen = set()
    grades = {r['answer']: r['game_grade'] for r in CATALOG['records']}
    for s in STAGES:
        validate_board(s['words'], minimum=6)
        shape = tuple(sorted((w['row'], w['col'], w['direction'],len(w['answer'])) for w in s['words']))
        assert shape not in seen
        seen.add(shape)
        assert s['time_limit'] == 300
        assert any(len(w['answer']) == 4 for w in s['words'])
        if s['id'] > 10:
            assert any(len(w['answer']) == 5 for w in s['words'])
            grade = min(2, (s['id']-1)//10)
            assert sum(grades[w['answer']] == grade for w in s['words']) >= (len(s['words'])+1)//2


def test_locked_stages_owner_and_no_answer_leak(stage_client):
    client, _ = stage_client
    stages = client.get(BASE+'/stages').json()['stages']
    assert stages[0]['unlocked'] and not stages[1]['unlocked']
    assert client.post(BASE+'/stages/2/attempts', json={'request_id': str(uuid.uuid4())}).status_code == 403
    run = start(client)
    assert 'answer' not in str(run)
    assert run['progress']['remaining_seconds'] == 300
    cookie = client.cookies.get('natmal_session')
    client.cookies.clear()
    client.post('/api/devices', json={}).raise_for_status()
    assert client.get(f"{BASE}/attempts/{run['id']}").status_code == 404
    client.cookies.clear(); client.cookies.set('natmal_session', cookie)
    assert client.get(BASE+'/stages').json()['current_attempt_id'] == run['id']


def test_wrong_answer_clears_server_draft_preserves_revealed_letters(stage_client):
    client, _ = stage_client
    run = start(client)
    word = words(client, run)[0]
    cell = word['row']*9+word['col']
    state = client.put(f"{BASE}/attempts/{run['id']}", json={'revision':0, 'request_id':str(uuid.uuid4()),
        'action':'letter','word_id':word['id'],'cell':cell}).json()
    run['progress'] = state
    state = submit(client, run, word, '힣'*len(word['answer'])).json()
    assert state['last_correct'] is False and word['id'] not in state['drafts']
    assert state['revealed'] == {str(cell): word['answer'][0]}
    reloaded = client.get(f"{BASE}/attempts/{run['id']}").json()
    assert word['id'] not in reloaded['progress']['drafts']


def test_five_minutes_survive_reload_and_retries_cannot_reset_active_timer(stage_client):
    client, clock = stage_client
    run = start(client)
    clock[0] += 299
    assert start(client)['id'] == run['id']
    assert client.get(f"{BASE}/attempts/{run['id']}").json()['progress']['remaining_seconds'] == 1
    assert client.post(BASE+'/stages/1/attempts', json={'request_id':str(uuid.uuid4()),'retry':True,
        'previous_attempt_id':run['id']}).status_code == 409
    assigned = words(client, run)
    run['progress'] = submit(client, run, assigned[0]).json()
    before = run['progress']['score']
    assert run['progress']['last_correct'] is True
    clock[0] += 1
    state = submit(client, run, assigned[1]).json()
    assert state['timed_out'] and state['remaining_seconds'] == 0
    assert len(state['solved']) == 1 and state['score'] == before and not state['completed']
    assert state['last_correct'] is None
    retry = start(client, retry=True, previous_attempt_id=run['id'])
    assert retry['id'] != run['id'] and retry['progress']['remaining_seconds'] == 300
    assert submit(client, run, assigned[0]).status_code == 409


def test_completion_unlocks_next_stage_once_and_awards_no_xp(stage_client):
    client, _ = stage_client
    run = start(client)
    assigned = words(client, run)
    for word in assigned:
        response = submit(client, run, word)
        response.raise_for_status(); run['progress'] = response.json()
    assert run['progress']['completed'] and run['progress']['xp_awarded'] == 0
    expected = sum(len(w['answer'])*400*min(index+1,5) for index,w in enumerate(assigned))+3000
    assert run['progress']['score'] == expected
    assert client.get('/api/me').json()['xp'] == 0
    saved = client.get(BASE+'/stages').json()
    assert saved['stages'][0]['cleared'] and saved['stages'][1]['unlocked']
    assert not saved['stages'][2]['unlocked'] and saved['current_attempt_id'] is None
    assert start(client, 2)['stage'] == 2


def test_start_idempotency_and_competing_moves(stage_client):
    client, _ = stage_client
    body = {'request_id':str(uuid.uuid4())}
    run = client.post(BASE+'/stages/1/attempts', json=body).json()
    assert client.post(BASE+'/stages/1/attempts', json=body).json()['id'] == run['id']
    assert client.post(BASE+'/stages/2/attempts', json=body).status_code == 409
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda word: submit(client, run, word), words(client, run)[:2]))
    assert sorted(r.status_code for r in results) == [200,409]
    saved = client.get(f"{BASE}/attempts/{run['id']}").json()['progress']
    assert saved['revision'] == 1 and len(saved['solved']) == 1


def test_missing_attempt_pointer_recovers_without_touching_other_records(stage_client):
    client, _ = stage_client
    run = start(client)
    if hasattr(client.app.state, 'store'):
        client.app.state.store.run(lambda work: work.delete('stage_runs', run['id']))
    else:
        import sqlite3
        with sqlite3.connect(client.app.state.db_path) as connection:
            connection.execute("DELETE FROM stage_records WHERE bucket='stage_runs' AND key=?", (run['id'],))
    assert client.get(BASE+'/stages').json()['current_attempt_id'] is None
    next_run = start(client)
    assert next_run['id'] != run['id']
    assert next_run['progress']['remaining_seconds'] == 300


def hint(client, run, word, **extra):
    return client.put(f"{BASE}/attempts/{run['id']}", json={
        'request_id': str(uuid.uuid4()), 'revision': run['progress']['revision'],
        'action': 'initial', 'word_id': word['id'], **extra})


def stored(client, bucket, key, change=None):
    def access(work):
        record = work.get(bucket, key)
        if change:
            change(record)
            work.set(bucket, key, record)
        return record
    if hasattr(client.app.state, 'store'):
        return client.app.state.store.run(access)
    import sqlite3
    from backend.stages import SqlStageWork
    with sqlite3.connect(client.app.state.db_path) as connection:
        return access(SqlStageWork(connection))


def clear(client, run, words):
    for word in words:
        result = submit(client, run, word)
        result.raise_for_status()
        run['progress'] = result.json()


def test_hints_are_shared_across_stages_retries_reload_and_duplicate_delivery(stage_client):
    client, clock = stage_client
    run = start(client)
    request_id = str(uuid.uuid4())
    assigned = words(client, run)
    response = hint(client, run, assigned[0], request_id=request_id)
    response.raise_for_status()
    assert response.json()['items'] == {'initial': 1, 'letter': 1, 'word': 0}
    assert hint(client, run, assigned[0], request_id=request_id).json()['items']['initial'] == 1
    run['progress'] = response.json()
    clear(client, run, assigned)
    second = start(client, 2)
    assert second['progress']['items']['initial'] == 1
    second_words = words(client, second)
    second['progress'] = hint(client, second, second_words[0]).json()
    assert second['progress']['items']['initial'] == 0
    assert client.get(f"{BASE}/attempts/{run['id']}").json()['progress']['items']['initial'] == 0
    # Replaying an old receipt returns today's shared balance without charging again.
    assert hint(client, {**run, 'progress': {'revision': 0}}, assigned[0], request_id=request_id).json()['items']['initial'] == 0
    clock[0] += 301
    retried = start(client, 2, retry=True, previous_attempt_id=second['id'])
    assert retried['progress']['items'] == {'initial': 0, 'letter': 1, 'word': 0}
    assert hint(client, retried, second_words[0]).status_code == 409


def test_last_hint_is_atomic_between_two_active_attempts(stage_client):
    client, _ = stage_client
    first = start(client)
    first_words = words(client, first)
    clear(client, first, first_words)
    first = start(client, retry=True, previous_attempt_id=first['id'])
    second = start(client, 2)
    second_words = words(client, second)
    first['progress'] = hint(client, first, first_words[0]).json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda pair: hint(client, *pair), [
            (first, first_words[1]), (second, second_words[0])]))
    assert sorted(result.status_code for result in results) == [200, 409]
    for run in (first, second):
        state = client.get(f"{BASE}/attempts/{run['id']}").json()['progress']
        assert state['items']['initial'] == 0


def test_legacy_stock_is_adopted_once_without_refilling(stage_client):
    client, _ = stage_client
    run = start(client)
    device = client.get('/api/me').json()['device_id']
    stored(client, 'stage_progression', device, lambda saved: saved.pop('hint_items'))
    stored(client, 'stage_runs', run['id'], lambda row: row['state'].update(items={'initial': 0, 'letter': 0, 'word': 0}))
    assert start(client)['progress']['items'] == {'initial': 0, 'letter': 0, 'word': 0}
    assert stored(client, 'stage_progression', device)['hint_items'] == {'initial': 0, 'letter': 0, 'word': 0}
    assert hint(client, run, words(client, run)[0]).status_code == 409


def test_old_final_clear_unlocks_expansion_and_all_new_stages_clear(stage_client):
    client, _ = stage_client
    start(client)
    device = client.get('/api/me').json()['device_id']
    record = {'best_score': 12345, 'stars': 3}
    stored(client, 'stage_progression', device, lambda saved: saved.update(unlocked=30, cleared={'30': record}))
    before = client.get(BASE+'/stages').json()
    assert before['stages'][30]['unlocked']
    for stage in range(31, 61):
        run = start(client, stage)
        assert run['total_stages'] == 60
        clear(client, run, words(client, run))
        assert run['progress']['completed']
    after = client.get(BASE+'/stages').json()
    assert after['stages'][29]['best_score'] == 12345
    assert after['stages'][29]['stars'] == 3
    assert after['stages'][-1]['cleared']
    assert client.post(BASE+'/stages/61/attempts', json={'request_id': str(uuid.uuid4())}).status_code == 404


def test_stage_server_rejects_non_korean_drafts_and_answers_without_spending_stock(stage_client):
    client, _ = stage_client
    run = start(client)
    word = words(client, run)[0]
    for action in ('draft', 'submit'):
        response = submit(client, run, word, 'ab', action=action)
        assert response.status_code == 422
    saved = client.get(f"{BASE}/attempts/{run['id']}").json()['progress']
    assert saved['revision'] == 0 and saved['items'] == run['progress']['items']
