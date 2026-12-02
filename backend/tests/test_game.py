import json
import unicodedata
from datetime import date

import pytest
from fastapi.testclient import TestClient

from backend.game import BOARDS, board, indices
from backend.main import create_app

ORIGIN = 'http://testserver'
DAY = date(2026, 11, 30)
PATH = f'/api/games/crossword/progress/{DAY}'


@pytest.fixture
def client(tmp_path):
    app = create_app(tmp_path / 'game.sqlite3', ORIGIN)
    app.state.today = lambda: DAY
    app.state.clock = lambda: 1000.0
    with TestClient(app, headers={'origin': ORIGIN, 'content-type': 'application/json'}) as c:
        c.post('/api/devices', json={}).raise_for_status()
        yield c


def action(c, kind='submit', word=None, guess=None, revision=None, request_id=None, **extra):
    word = word or board(DAY)[0]
    if revision is None:
        revision = c.get(PATH).json()['revision']
    return c.put(PATH, json={
        'revision': revision, 'request_id': request_id or f'request-{revision:06}',
        'action': kind, 'word_id': word['id'],
        'guess': word['answer'] if guess is None else guess, **extra,
    })


def test_public_puzzles_hide_answers(client):
    result = client.get(f'/api/games/crossword/puzzles/{DAY}')
    assert result.status_code == 200
    assert 'answer' not in result.text and 'hash' not in result.text
    assert len(result.json()['words']) >= 16
    assert result.headers['cache-control'] == 'no-store'


def test_guest_cookie_idempotence_and_protection(client):
    old = client.get('/api/me').json()
    response = client.post('/api/devices', json={})
    assert response.json()['device_id'] == old['device_id']
    assert not response.headers.get('set-cookie')
    app = client.app
    other = TestClient(app, headers={'origin': ORIGIN})
    issued = other.post('/api/devices', json={})
    cookie = issued.headers['set-cookie'].lower()
    assert 'httponly' in cookie and 'samesite=strict' in cookie
    assert 'token' not in issued.text
    assert other.get(PATH).json()['solved'] == []


@pytest.mark.parametrize('origin', ['https://evil.test', '', 'null'])
def test_origin_required(client, origin):
    assert client.post('/api/devices', json={}, headers={'origin': origin}).status_code == 403


def test_json_and_size_limits(client):
    assert client.post('/api/devices', content='x', headers={
        'content-type': 'text/plain'}).status_code == 415
    assert client.post('/api/devices', content='x'*9000).status_code == 413


def test_score_combo_nfc_wrong_and_hints(client):
    first, second, third = board(DAY)[:3]
    result = action(client, word=first, guess=unicodedata.normalize('NFD', first['answer']))
    assert result.status_code == 200
    assert result.json()['score'] == len(first['answer'])*400
    assert result.json()['combo'] == 2
    before = result.json()['score']
    result = action(client, word=second)
    assert result.json()['score'] == before + len(second['answer'])*800
    result = action(client, word=third, guess='가'*len(third['answer']))
    assert result.json()['last_correct'] is False
    assert result.json()['combo'] == 1
    before = result.json()['score']
    hint = action(client, 'initial', word=third, guess='')
    assert hint.json()['items']['initial'] == 1
    assert hint.json()['initials'][third['id']]
    assert action(client, 'initial', word=third, guess='').status_code == 409
    result = action(client, word=third)
    assert result.json()['score'] == before + len(third['answer'])*200


def test_idempotency_and_conflicting_revisions(client):
    first, second = board(DAY)[:2]
    original = action(client, 'initial', word=first, guess='', revision=0, request_id='same-hint-1')
    replay = action(client, 'initial', word=first, guess='', revision=0, request_id='same-hint-1')
    assert replay.json() == original.json()
    assert replay.json()['hints_used'] == 1
    assert action(client, word=second, revision=0, request_id='different-id').status_code == 409
    assert action(client, 'initial', word=second, guess='', revision=0,
                  request_id='same-hint-1').status_code == 409


@pytest.mark.parametrize('guess', ['ㄱㄴ', 'abc', '<script>', '가'*20])
def test_bad_guesses_do_not_start_clock(client, guess):
    assert action(client, guess=guess).status_code == 422
    p = client.get(PATH).json()
    assert p['revision'] == 0 and p['started_at'] is None


def test_unknown_client_fields_rejected(client):
    assert action(client, score=999999).status_code == 422
    assert action(client, elapsed_seconds=0).status_code == 422


def test_server_timer_and_completion_awarded_once(client):
    action(client, 'draft', guess='')
    assert client.get(PATH).json()['started_at'] is None
    action(client, 'draft', guess=board(DAY)[0]['answer'][0])
    client.app.state.clock = lambda: 1601.0
    for word in board(DAY):
        response = action(client, word=word)
        assert response.status_code == 200, response.text
    p = response.json()
    assert p['completed'] and p['stars'] == 1
    assert p['elapsed_seconds'] == 601
    assert p['xp_awarded'] == 150
    me = client.get('/api/me').json()
    assert me['xp'] == 150 and me['streak'] == 1
    client.app.state.clock = lambda: 2000.0
    assert client.get(PATH).json()['elapsed_seconds'] == 601
    assert action(client).status_code == 409
    assert client.get('/api/me').json()['xp'] == 150


def test_letter_is_bound_to_word_and_no_double_charge(client):
    w = board(DAY)[0]
    invalid = next(i for i in range(81) if i not in indices(w))
    assert action(client, 'letter', guess='', cell=invalid).status_code == 422
    result = action(client, 'letter', guess='', cell=indices(w)[0])
    assert result.json()['items']['letter'] == 0
    assert result.json()['revealed'][str(indices(w)[0])] == w['answer'][0]
    assert action(client, 'letter', guess='', cell=indices(w)[1]).status_code == 409
    assert action(client, 'word', guess='').status_code == 409


def test_link_transfers_not_merges_and_revokes_old_sessions(client):
    origin_profile = client.get('/api/me').json()
    action(client)
    code = client.post('/api/link-codes', json={}).json()['code']
    other = TestClient(client.app, headers={'origin': ORIGIN})
    other.post('/api/devices', json={}).raise_for_status()
    result = other.post('/api/link-codes/redeem', json={'code': code})
    assert result.status_code == 200
    assert result.json()['device_id'] == origin_profile['device_id']
    assert len(other.get(PATH).json()['solved']) == 1
    assert client.get('/api/me').status_code == 401
    assert other.post('/api/link-codes/redeem', json={'code': code}).status_code == 400


def test_expired_and_replaced_codes(client):
    first = client.post('/api/link-codes', json={}).json()['code']
    second = client.post('/api/link-codes', json={}).json()['code']
    assert client.post('/api/link-codes/redeem', json={'code': first}).status_code == 400
    client.app.state.clock = lambda: 1000+86401
    assert client.post('/api/link-codes/redeem', json={'code': second}).status_code == 400


def test_failed_redeem_attempts_are_rate_limited(client):
    for _ in range(10):
        assert client.post('/api/link-codes/redeem', json={'code': 'AAAAAAAAAAAA'}).status_code == 400
    assert client.post('/api/link-codes/redeem', json={'code': 'AAAAAAAAAAAA'}).status_code == 429


@pytest.mark.parametrize('name', ['<script>', '관리자', 'ab_cd', 'a', 'admin123'])
def test_nickname_validation(client, name):
    assert client.patch('/api/me', json={'nickname': name}).status_code == 422


def test_nickname_and_restart_persistence(client):
    result = client.patch('/api/me', json={'nickname': '낱말친구'})
    assert result.json()['nickname'] == '낱말친구'
    action(client)
    restarted = create_app(client.app.state.db_path, ORIGIN)
    restarted.state.today = lambda: DAY
    restarted.state.clock = lambda: 1100
    other = TestClient(restarted, cookies=dict(client.cookies), headers={'origin': ORIGIN})
    assert other.get('/api/me').json()['nickname'] == '낱말친구'
    assert len(other.get(PATH).json()['solved']) == 1


def test_date_bounds(client):
    for day in ('2026-12-01', '2026-11-23'):
        assert client.get(f'/api/games/crossword/puzzles/{day}').status_code == 404
    assert client.get('/api/games/crossword/puzzles/not-a-date').status_code == 422
    assert client.get('/api/games/crossword/today').json() == {'date': str(DAY)}


def test_all_fixture_boards_have_legal_connected_crossings():
    for words in BOARDS:
        assert 16 <= len(words) <= 22
        assert len({w['answer'] for w in words}) == len(words)
        grid, owners = {}, {}
        for w in words:
            cells = indices(w)
            assert len(cells) == len(w['answer'])
            assert all(0 <= x < 81 for x in cells)
            for cell, char in zip(cells, w['answer']):
                assert grid.get(cell, char) == char
                grid[cell] = char
                owners.setdefault(cell, []).append(w['id'])
        reached = {words[0]['id']}
        while True:
            expanded = reached | {owner for group in owners.values() if set(group) & reached
                                  for owner in group}
            if expanded == reached:
                break
            reached = expanded
        assert len(reached) == len(words)
        # Every contiguous horizontal/vertical run of 2+ cells must be a declared word.
        runs = {tuple(indices(w)) for w in words}
        for vertical in (False, True):
            for outer in range(9):
                run = []
                for inner in range(10):
                    cell = inner*9+outer if vertical else outer*9+inner
                    if inner < 9 and cell in grid:
                        run.append(cell)
                    else:
                        if len(run) > 1:
                            assert tuple(run) in runs
                        run = []


def test_no_plaintext_session_or_codes_in_storage(client):
    import sqlite3
    code = client.post('/api/link-codes', json={}).json()['code']
    with sqlite3.connect(client.app.state.db_path) as conn:
        dump = '\n'.join(conn.iterdump())
    assert client.cookies.get('natmal_session') not in dump
    assert code not in dump
    assert json.loads(client.get(PATH).text)['score'] == 0


def test_human_hair_clothing_frames_persist_without_changing_game_progress(client):
    action(client)
    before = client.get(PATH).json()
    for gender, hairs in [('male', ['short', 'side', 'wavy']), ('female', ['bob', 'long', 'pony'])]:
        for hair in hairs:
            for outfit in ['basic', 'sky', 'coral', 'vest']:
                result = client.patch('/api/me', json={'gender': gender, 'hair': hair, 'outfit': outfit, 'frame': 'pink'})
                assert result.status_code == 200
                saved = client.get('/api/me').json()
                assert (saved['gender'], saved['hair'], saved['outfit'], saved['frame']) == (gender, hair, outfit, 'pink')
                assert client.get(PATH).json() == before
    assert client.patch('/api/me', json={'gender': 'male', 'hair': 'pony'}).status_code == 422
    assert client.patch('/api/me', json={'gender': 'male'}).json()['hair'] == 'short'
    assert client.patch('/api/me', json={'avatar': 'cat'}).status_code == 422
    assert client.patch('/api/me', json={'frame': 'paid-gold'}).status_code == 422


def test_guest_records_are_isolated(client):
    action(client)
    other = TestClient(client.app, headers={'origin': ORIGIN})
    other.post('/api/devices', json={}).raise_for_status()
    assert other.get(PATH).json()['solved'] == []
    assert other.get('/api/me').json()['device_id'] != client.get('/api/me').json()['device_id']


def test_two_simultaneous_actions_commit_only_one_revision(client):
    from concurrent.futures import ThreadPoolExecutor
    word = board(DAY)[0]

    def submit(request_id):
        with TestClient(client.app, headers={'origin': ORIGIN}, cookies=dict(client.cookies)) as c:
            return c.put(PATH, json={'revision': 0, 'request_id': request_id,
                         'action': 'submit', 'word_id': word['id'], 'guess': word['answer']})

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(submit, ['concurrent-1', 'concurrent-2']))
    assert sorted(r.status_code for r in results) == [200, 409]
    progress = client.get(PATH).json()
    assert progress['revision'] == 1
    assert progress['solved'] == [word['id']]
    assert progress['score'] == len(word['answer'])*400


def test_word_reveal_hint_keeps_combo_reset():
    from backend.game import apply
    from backend.models import Action, Items, Progress

    word = board(DAY)[0]
    state = Progress(combo=4, items=Items(word=1))
    result = apply(state, Action(revision=0, request_id='word-hint-test',
                   action='word', word_id=word['id']), DAY, 1000)
    assert result.combo == 1  # Revealing a word is a hint, not an unaided streak.
    assert result.score == len(word['answer'])*200
    assert result.solved == [word['id']]
    assert result.items.word == 0 and result.hints_used == 1


def test_cosmetic_collections_persist_independently_without_changing_progress(client):
    action(client).raise_for_status()
    progress = client.get(PATH).json()
    fashions = ['everyday', 'party', 'winter', 'summer', 'club', 'campus', 'sport',
                'picnic', 'rain', 'pajama', 'marine', 'skate', 'vintage', 'festival', 'explorer']
    for fashion in fashions:
        result = client.patch('/api/me', json={
            'outfit': fashion, 'bottom': fashion, 'shoes': fashion,
            'hat': 'rabbit', 'hair_color': 'pink', 'held': 'balloon-star',
        })
        assert result.status_code == 200, result.text
        profile = result.json()
        assert profile['outfit'] == profile['bottom'] == profile['shoes'] == fashion
    client.patch('/api/me', json={
        'eyewear': 'round-gold', 'neckwear': 'fluffy-blue', 'gloves': 'mitten-blue',
    }).raise_for_status()
    client.patch('/api/me', json={'hat': 'none'}).raise_for_status()
    saved = client.get('/api/me').json()
    assert saved['hair_color'] == 'pink' and saved['held'] == 'balloon-star'
    assert saved['eyewear'] == 'round-gold' and saved['gloves'] == 'mitten-blue'
    assert saved['neckwear'] == 'fluffy-blue' and saved['hat'] == 'none'
    assert client.get(PATH).json() == progress
    for invalid in [{'hat': 'round-gold'}, {'outfit': 'paid-admin'}, {'xp': 999999}]:
        assert client.patch('/api/me', json=invalid).status_code == 422
