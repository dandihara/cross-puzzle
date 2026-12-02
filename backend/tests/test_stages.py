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


@pytest.fixture(params=['sqlite', 'firestore'])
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


def test_stage_content_is_graded_connected_varied_and_has_long_words():
    assert len(STAGES) == 30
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
            grade = (s['id']-1)//10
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
    word = STAGES[0]['words'][0]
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
    run['progress'] = submit(client, run, STAGES[0]['words'][0]).json()
    before = run['progress']['score']
    assert run['progress']['last_correct'] is True
    clock[0] += 1
    state = submit(client, run, STAGES[0]['words'][1]).json()
    assert state['timed_out'] and state['remaining_seconds'] == 0
    assert len(state['solved']) == 1 and state['score'] == before and not state['completed']
    assert state['last_correct'] is None
    retry = start(client, retry=True, previous_attempt_id=run['id'])
    assert retry['id'] != run['id'] and retry['progress']['remaining_seconds'] == 300
    assert submit(client, run, STAGES[0]['words'][0]).status_code == 409


def test_completion_unlocks_next_stage_once_and_awards_no_xp(stage_client):
    client, _ = stage_client
    run = start(client)
    for word in STAGES[0]['words']:
        response = submit(client, run, word)
        response.raise_for_status(); run['progress'] = response.json()
    assert run['progress']['completed'] and run['progress']['xp_awarded'] == 0
    expected = sum(len(w['answer'])*400*min(index+1,5) for index,w in enumerate(STAGES[0]['words']))+3000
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
        results = list(pool.map(lambda word: submit(client, run, word), STAGES[0]['words'][:2]))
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
