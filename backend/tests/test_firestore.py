"""Real Firestore emulator integration; never connects to the user's production project."""
import json
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient
from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore

from backend.firestore_app import create_app
from backend.firestore_store import FirestoreStore, digest
from backend.game import board

pytestmark = pytest.mark.skipif(not os.getenv('FIRESTORE_EMULATOR_HOST'), reason='Requires the isolated Firestore emulator')
ORIGIN = 'http://testserver'
DAY = date(2026, 11, 30)
PATH = '/api/games/crossword/progress/2026-11-30'


@pytest.fixture
def client():
    db = firestore.Client(project='demo-cross-puzzle', credentials=AnonymousCredentials())
    store = FirestoreStore(db, 'cross_puzzle_test_'+uuid.uuid4().hex)
    app = create_app(store, ORIGIN)
    app.state.today = lambda: DAY
    app.state.clock = lambda: 1000
    with TestClient(app, headers={'origin': ORIGIN}) as client:
        client.post('/api/devices', json={}).raise_for_status()
        yield client
    db.close()


def action(client, revision=0, request_id=None, word=None):
    word = word or board(DAY)[0]
    return client.put(PATH, json={'revision': revision, 'request_id': request_id or str(uuid.uuid4()),
                                  'action': 'submit', 'word_id': word['id'], 'guess': word['answer']})


def test_firestore_cosmetics_all_fashion_slots_and_partial_updates_preserve_progress(client):
    action(client).raise_for_status()
    before = client.get(PATH).json()
    fashions = ['everyday','party','winter','summer','club','campus','sport','picnic','rain','pajama','marine','skate','vintage','festival','explorer']
    for fashion in fashions:
        result = client.patch('/api/me', json={'outfit': fashion, 'bottom': fashion, 'shoes': fashion,
                                               'hat': 'rabbit', 'hair_color': 'pink', 'held': 'balloon-star'})
        assert result.status_code == 200, result.text
        assert result.json()['outfit'] == result.json()['bottom'] == result.json()['shoes'] == fashion
    client.patch('/api/me', json={'eyewear': 'round-gold', 'neckwear': 'fluffy-blue', 'gloves': 'mitten-blue'}).raise_for_status()
    client.patch('/api/me', json={'hat': 'none'}).raise_for_status()
    profile = client.get('/api/me').json()
    assert profile['hair_color'] == 'pink' and profile['held'] == 'balloon-star'
    assert profile['eyewear'] == 'round-gold' and profile['gloves'] == 'mitten-blue'
    assert client.get(PATH).json() == before
    assert client.patch('/api/me', json={'outfit':'paid-admin','xp':999999}).status_code == 422
    assert client.patch('/api/me', json={'hat':'round-gold'}).status_code == 422


def test_firestore_progress_replay_conflict_and_owner_isolation(client):
    request_id = str(uuid.uuid4())
    first = action(client, request_id=request_id)
    assert first.status_code == 200
    assert action(client, request_id=request_id).json() == first.json()
    assert action(client, request_id=request_id, word=board(DAY)[1]).status_code == 409
    assert action(client).status_code == 409
    with TestClient(client.app, headers={'origin':ORIGIN}) as other:
        other.post('/api/devices', json={}).raise_for_status()
        assert other.get(PATH).json()['solved'] == []
    assert client.get(PATH).json()['revision'] == 1


def test_firestore_simultaneous_submissions_commit_once(client):
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: action(client).status_code, range(2)))
    assert sorted(results) == [200,409]
    saved = client.get(PATH).json()
    assert saved['revision'] == 1 and len(saved['solved']) == 1


def test_firestore_completion_awards_xp_once_and_survives_new_app(client):
    for revision, word in enumerate(board(DAY)):
        result = action(client, revision=revision, word=word)
        assert result.status_code == 200, result.text
    state = result.json()
    assert state['completed'] and state['xp_awarded'] > 0
    profile = client.get('/api/me').json()
    assert profile['xp'] == state['xp_awarded'] and profile['streak'] == 1
    app = create_app(client.app.state.store, ORIGIN)
    app.state.today = lambda: DAY; app.state.clock = lambda:1000
    with TestClient(app, headers={'origin':ORIGIN}, cookies=dict(client.cookies)) as restarted:
        assert restarted.get(PATH).json() == state
        assert restarted.get('/api/me').json()['xp'] == profile['xp']
        replay = restarted.put(PATH, json={'revision':state['revision'], 'request_id':str(uuid.uuid4()),
                         'action':'submit', 'word_id':board(DAY)[0]['id'], 'guess':board(DAY)[0]['answer']})
        assert replay.status_code == 409  # Completed puzzles cannot be changed or farmed again.
        assert restarted.get('/api/me').json()['xp'] == profile['xp']


def test_firestore_link_rotation_single_use_and_session_revocation(client):
    action(client).raise_for_status()
    previous = client.post('/api/link-codes', json={}).json()['code']
    latest = client.post('/api/link-codes', json={}).json()['code']
    original_token = client.cookies.get('natmal_session')
    with TestClient(client.app, headers={'origin':ORIGIN}) as other:
        other.post('/api/devices', json={}).raise_for_status()
        other_token = other.cookies.get('natmal_session')
        assert other.post('/api/link-codes/redeem', json={'code':previous}).status_code == 400
        transferred = other.post('/api/link-codes/redeem', json={'code':latest})
        assert transferred.status_code == 200
        assert len(other.get(PATH).json()['solved']) == 1
        assert client.get('/api/me').status_code == 401
        assert other.post('/api/link-codes/redeem', json={'code':latest}).status_code == 400
        with TestClient(client.app, headers={'origin':ORIGIN}, cookies={'natmal_session':other_token}) as old:
            assert old.get('/api/me').status_code == 401
    store = client.app.state.store
    documents = []
    for collection in ('devices','sessions','links'):
        documents.extend(snapshot.to_dict() for snapshot in store.root.collection(collection).stream())
    dump = json.dumps(documents)
    assert original_token not in dump and other_token not in dump
    assert previous not in dump and latest not in dump


def test_firestore_board_replay_race_restart_and_opponent_ownership(client):
    base = '/api/games/gomoku/matches'
    body = {'request_id':str(uuid.uuid4()),'mode':'local','black_skin':'dragon','white_skin':'rat'}
    created = client.post(base,json=body).json()
    assert client.post(base,json=body).json()['id'] == created['id']
    path = f'{base}/{created["id"]}/actions'
    def move(cell):
        return client.post(path,json={'request_id':str(uuid.uuid4()),'revision':0,'player':1,'cell':cell}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(move,[112,113])) == [200,409]
    with TestClient(client.app,headers={'origin':ORIGIN}) as other:
        other.post('/api/devices',json={}).raise_for_status()
        assert other.get(f'{base}/{created["id"]}').status_code == 404
    client.post(base,json={**body,'request_id':str(uuid.uuid4())}).raise_for_status()
    old = client.get(f'{base}/{created["id"]}').json()
    assert old['moves'] == 1 and old['status'] == 'abandoned'
    assert client.get('/api/me').json()['xp'] == 0


def test_game_actions_use_two_transactions_and_keep_server_validation(client, monkeypatch):
    store = client.app.state.store
    original_run = store.run
    calls = []

    def track(work):
        calls.append(work)
        return original_run(work)

    match = client.post('/api/games/gomoku/matches', json={
        'request_id': str(uuid.uuid4()), 'mode': 'local',
    }).json()
    base = '/api/games/crossword'
    attempt = client.post(f'{base}/stages/1/attempts', json={'request_id': str(uuid.uuid4())}).json()
    monkeypatch.setattr(store, 'run', track)
    client.post(f'/api/games/gomoku/matches/{match["id"]}/actions', json={
        'request_id': str(uuid.uuid4()), 'revision': 0, 'player': 1, 'cell': 0,
    }).raise_for_status()
    assert len(calls) == 2
    calls.clear()
    client.put(f'{base}/attempts/{attempt["id"]}', json={
        'request_id': str(uuid.uuid4()), 'revision': attempt['progress']['revision'],
        'action': 'draft', 'word_id': attempt['puzzle']['words'][0]['id'], 'guess': '가',
    }).raise_for_status()
    assert len(calls) == 2


@pytest.mark.parametrize('game',['gomoku','reversi'])
def test_firestore_ai_white_opening_resign_and_no_reward_farming(client,game):
    base=f'/api/games/{game}/matches'
    created=client.post(base,json={'request_id':str(uuid.uuid4()),'mode':'ai','human_color':2}).json()
    assert created['moves']==1 and created['turn']==2
    path=f'{base}/{created["id"]}/actions'
    moved=client.post(path,json={'request_id':str(uuid.uuid4()),'revision':0,'player':2,'cell':created['legal_moves'][0]}).json()
    assert moved['moves']>=3 and moved['turn']==2
    ended=client.post(path,json={'request_id':str(uuid.uuid4()),'revision':moved['revision'],'player':2,'action':'resign'}).json()
    assert ended['winner']==1 and ended['reason']=='resign'
    assert client.get('/api/me').json()['xp']==0


def test_firestore_enforces_origin_json_size_and_server_fields(client):
    assert client.patch('/api/me',json={'hat':'rat'},headers={'origin':'https://evil.example'}).status_code==403
    assert client.patch('/api/me',content='{}',headers={'content-type':'text/plain'}).status_code==415
    assert client.patch('/api/me',content=' '*8193,headers={'content-type':'application/json'}).status_code==413
    assert client.put(PATH,json={'revision':0,'request_id':'bad-score','score':999999}).status_code==422
    assert client.get('/.local/sonilo.env').status_code==404


def test_firestore_rate_limit_reuses_records_and_does_not_write_when_blocked(client):
    store = client.app.state.store
    limits = store.root.collection('limits')
    subject = digest('ip:testclient')
    old = limits.document(digest(f'profile:{subject}:16'))
    old.set({'count': 59, 'expires': 1080})
    profile_keys = [f'profile:{subject}', f"profile:{digest('device:' + client.get('/api/me').json()['device_id'])}"]
    stable = [limits.document(digest(key)) for key in profile_keys]

    client.patch('/api/me', json={'hat': 'rat'}).raise_for_status()
    snapshots = [ref.get() for ref in stable]
    assert [row.to_dict() for row in snapshots] == [{'bucket': 16, 'count': 60}, {'bucket': 16, 'count': 1}]

    for _ in range(3):
        blocked = client.patch('/api/me', json={'hat': 'rabbit'})
        assert blocked.status_code == 429 and blocked.headers['retry-after'] == '20'
    assert [ref.get().update_time for ref in stable] == [row.update_time for row in snapshots]
    assert client.get('/api/me').json()['hat'] == 'rat'

    client.app.state.clock = lambda: 1020
    client.patch('/api/me', json={'hat': 'rabbit'}).raise_for_status()
    assert [ref.get().to_dict() for ref in stable] == [{'bucket': 17, 'count': 1}] * 2
    assert old.get().to_dict()['count'] == 59


def test_firestore_catalog_bootstrap_and_server_only_answers(client):
    from backend.catalog import bootstrap
    start = date(2026, 12, 3)
    store = client.app.state.store
    assert bootstrap(store, start)['new'] == 150
    assert bootstrap(store, start, True)['new'] == 150
    assert bootstrap(store, start, True)['unchanged'] == 150
    client.app.state.today = lambda: start
    public = client.get('/api/games/crossword/puzzles/2026-12-03')
    assert public.status_code == 200 and public.json()['sample'] is False
    assert 'answer' not in public.text and 'content_hash' not in public.text
    private = store.run(lambda work: work.get('puzzles', start.isoformat()))
    path = '/api/games/crossword/progress/2026-12-03'
    for revision, word in enumerate(private['words']):
        response = client.put(path, json={'revision': revision, 'request_id': str(uuid.uuid4()),
            'action': 'submit', 'word_id': word['id'], 'guess': word['answer']})
        assert response.status_code == 200, response.text
    assert response.json()['completed'] and client.get('/api/me').json()['xp'] > 0
    assert client.get('/api/games/crossword/puzzles/2026-12-02').json()['sample'] is True


@pytest.mark.parametrize('legacy', [False, True])
def test_firestore_catalog_publication_preserves_existing_players_board_and_progress(client, legacy):
    from backend.catalog import bootstrap
    start = date(2026, 12, 3)
    client.app.state.today = lambda: start
    path = '/api/games/crossword/progress/2026-12-03'
    puzzle_path = '/api/games/crossword/puzzles/2026-12-03'
    before = client.get(puzzle_path).json()
    word = board(start)[0]
    client.put(path, json={'revision': 0, 'request_id': str(uuid.uuid4()), 'action': 'submit',
                          'word_id': word['id'], 'guess': word['answer']}).raise_for_status()
    if legacy:
        device = client.get('/api/me').json()['device_id']
        def older_record(work):
            key = f'{device}:{start.isoformat()}'
            row = work.get('progress', key)
            row.pop('puzzle_snapshot')
            row.pop('puzzle_sample')
            work.set('progress', key, row)
        client.app.state.store.run(older_record)
    progress = client.get(path).json()
    profile = client.get('/api/me').json()
    bootstrap(client.app.state.store, start, True)
    assert client.get(puzzle_path).json() == before
    assert client.get(path).json() == progress and client.get('/api/me').json() == profile
    second = board(start)[1]
    assert client.put(path, json={'revision': 1, 'request_id': str(uuid.uuid4()), 'action': 'submit',
        'word_id': second['id'], 'guess': second['answer']}).status_code == 200
    with TestClient(client.app, headers={'origin': ORIGIN}) as fresh:
        fresh.post('/api/devices', json={}).raise_for_status()
        assert fresh.get(puzzle_path).json()['sample'] is False
