"""Online invite rooms: membership, server-derived colors, idempotency, races and expiry (SQLite)."""
import json
import os
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from backend.board_rooms import (
    FINISHED_TTL,
    PRESENCE_ONLINE_PLAYING,
    PRESENCE_WRITE,
    TURN_GRACE,
    TURN_IDLE,
    TURN_IDLE_DISCONNECTED,
    WAIT_TTL,
)
from backend.main import create_app

ORIGIN = 'http://testserver'


class Clock:
    def __init__(self):
        self.now = 1_000_000.0

    def __call__(self):
        return self.now


@pytest.fixture(params=['sqlite', 'firestore'])
def world(tmp_path, request):
    client_db = None
    if request.param == 'firestore':
        if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8088':
            pytest.skip('Requires the isolated Firestore emulator')
        from google.auth.credentials import AnonymousCredentials
        from google.cloud import firestore
        from backend.firestore_app import create_app as firestore_app
        from backend.firestore_store import FirestoreStore
        client_db = firestore.Client(project='demo-cross-puzzle', credentials=AnonymousCredentials())
        store = FirestoreStore(client_db, 'cross_puzzle_test_rooms_'+uuid.uuid4().hex)
        app = firestore_app(store, ORIGIN)
    else:
        app = create_app(tmp_path/'rooms.sqlite3', ORIGIN)
    clock = Clock()
    app.state.clock = clock
    clients = []

    def player():
        client = TestClient(app, headers={'origin': ORIGIN})
        client.__enter__()
        client.post('/api/devices', json={}).raise_for_status()
        clients.append(client)
        return client
    yield app, clock, player
    for client in clients:
        client.__exit__(None, None, None)
    if client_db is not None:
        client_db.close()


def stored_record(app, bucket, key, update=None):
    """Read/inject a test position through the selected storage's transaction interface."""
    def access(work):
        record = work.get(bucket, key)
        if update is not None:
            update(record)
            work.set(bucket, key, record)
        return record
    if hasattr(app.state, 'store'):
        return app.state.store.run(access)
    import sqlite3
    from backend.stages import SqlStageWork
    with sqlite3.connect(app.state.db_path) as connection:
        return access(SqlStageWork(connection))


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


def rid():
    return str(uuid.uuid4())


def open_room(host, guest, game='gomoku'):
    room = ok(host.post(f'/api/games/{game}/rooms', json={'request_id': rid(), 'skin': 'dragon'}))
    joined = ok(guest.post(f'/api/games/{game}/rooms/join', json={'code': room['code'].lower(), 'skin': 'rat'}))
    assert joined['id'] == room['id'] and joined['you'] == 1
    base = f'/api/games/{game}/rooms/{room["id"]}'
    ok(host.post(base+'/ready', json={'ready': True}))
    started = ok(guest.post(base+'/ready', json={'ready': True}))
    assert started['status'] == 'playing' and started['match']['mode'] == 'online'
    return base, started


def move(client, base, revision, cell, request_id=None):
    return client.post(base+'/actions', json={'request_id': request_id or rid(), 'revision': revision, 'cell': cell})


def test_full_gomoku_game_both_sides_see_the_same_result(world):
    _, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest)
    assert [s['color'] for s in room['seats']] == [1, 2]
    assert room['match']['players'][0]['skin'] == 'dragon' and room['match']['players'][1]['skin'] == 'rat'
    revision = 0
    for step in range(9):  # black: 0..4 on row 0, white: row 2
        client, cell = (host, step//2) if step % 2 == 0 else (guest, 30+step//2)
        state = ok(move(client, base, revision, cell))['match']
        revision = state['revision']
    for client in (host, guest):
        final = ok(client.get(base))['room']
        assert final['status'] == 'finished'
        assert final['match']['winner'] == 1 and final['match']['reason'] == 'line'
        assert final['match']['winning_cells'] == [0, 1, 2, 3, 4]


def test_unchanged_poll_is_small_and_waiting_room_restores_after_refresh(world):
    _, _, player = world
    host, guest = player(), player()
    room = ok(host.post('/api/games/reversi/rooms', json={'request_id': rid()}))
    base = f'/api/games/reversi/rooms/{room["id"]}'
    quiet = host.get(base, params={'since': room['revision']})
    assert ok(quiet) == {'changed': False, 'revision': room['revision'], 'server_time': quiet.json()['server_time'],
                         'opponent_online': False, 'room': None}
    assert len(quiet.content) < 120
    assert ok(host.get('/api/games/reversi/rooms/current'))['id'] == room['id']
    assert host.get('/api/games/gomoku/rooms/current').json() is None
    ok(guest.post('/api/games/reversi/rooms/join', json={'code': room['code']}))
    changed = ok(host.get(base, params={'since': room['revision']}))
    assert changed['changed'] and changed['opponent_online'] and changed['room']['seats'][1]['nickname']


def test_outsiders_forgery_wrong_turn_and_full_room_are_rejected(world):
    _, _, player = world
    host, guest, stranger = player(), player(), player()
    base, room = open_room(host, guest)
    assert stranger.get(base).status_code == 404
    assert move(stranger, base, 0, 112).status_code == 404
    assert stranger.post('/api/games/gomoku/rooms/join', json={'code': room['code']}).status_code == 409
    forged = guest.post(base+'/actions', json={'request_id': rid(), 'revision': 0, 'cell': 112, 'player': 1})
    assert forged.status_code == 422
    assert move(guest, base, 0, 112).status_code == 409  # white cannot play black's turn
    assert ok(move(host, base, 0, 112))['match']['board'][112] == 1
    assert move(host, base, 1, 113).status_code == 409   # and black cannot play twice
    # The online match is not reachable through the single-owner match API.
    assert host.get(f'/api/games/gomoku/matches/{room["match"]["id"]}').status_code == 404


def test_responses_never_expose_account_ids_or_tokens(world):
    _, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest)
    text = json.dumps(ok(host.get(base))) + json.dumps(room)
    for client in (host, guest):
        me = ok(client.get('/api/me'))
        assert me['device_id'] not in text
        assert client.cookies.get('natmal_session') not in text


def test_replay_conflicting_retry_and_stale_revision_apply_once(world):
    _, _, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    request_id = rid()
    first = ok(move(host, base, 0, 112, request_id))
    again = ok(move(host, base, 0, 112, request_id))
    assert again['match'] == first['match'] and again['match']['moves'] == 1
    assert move(host, base, 0, 113, request_id).status_code == 409   # same id, different content
    assert move(guest, base, 0, 113).status_code == 409              # stale revision
    assert ok(move(guest, base, 1, 113))['match']['moves'] == 2


def test_two_people_racing_for_the_last_seat_get_one_seat(world):
    _, _, player = world
    host, first, second = player(), player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))

    def join(client):
        return client.post('/api/games/gomoku/rooms/join', json={'code': room['code']}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(join, [first, second])) == [200, 409]


def test_same_account_second_tab_and_join_retry_keep_one_seat(world):
    _, _, player = world
    host, guest = player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))
    assert ok(host.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))['you'] == 0
    second_tab = TestClient(host.app, headers={'origin': ORIGIN}, cookies=dict(host.cookies))
    assert ok(second_tab.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))['you'] == 0
    for _ in range(2):
        assert ok(guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))['you'] == 1
    view = ok(host.get(f'/api/games/gomoku/rooms/{room["id"]}'))['room']
    assert view['seats'][1] is not None and view['seats'][0]['nickname'] != view['seats'][1]['nickname']


def test_create_replay_and_conflicting_create(world):
    _, _, player = world
    host = player()
    body = {'request_id': rid(), 'skin': 'tiger'}
    room = ok(host.post('/api/games/gomoku/rooms', json=body))
    assert ok(host.post('/api/games/gomoku/rooms', json=body))['id'] == room['id']
    assert host.post('/api/games/gomoku/rooms', json={**body, 'skin': 'dog'}).status_code == 409


def test_waiting_code_expires_and_unknown_codes_are_rate_limited(world):
    _, clock, player = world
    host, guest, guesser = player(), player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))
    clock.now += WAIT_TTL + 1
    assert guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']}).status_code == 410
    polled = ok(host.get(f'/api/games/gomoku/rooms/{room["id"]}'))['room']
    assert polled['status'] == 'closed' and polled['closed_reason'] == 'expired'
    assert host.get('/api/games/gomoku/rooms/current').json() is None
    # Budget is per account AND per IP; the test clients share one IP and the guest used one attempt.
    codes = [guesser.post('/api/games/gomoku/rooms/join', json={'code': f'ZZZZ{i:02d}'}).status_code for i in range(20)]
    assert codes[:19] == [404]*19 and codes[19] == 429
    assert guesser.post('/api/games/gomoku/rooms/join', json={'code': 'BAD!!!'}).status_code == 422




def test_simultaneous_resign_and_move_commit_exactly_one(world):
    _, _, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(move(host, base, 0, 112))

    def send(kind):
        client, body = (guest, {'request_id': rid(), 'revision': 1, 'cell': 113}) if kind == 'move' else \
            (host, {'request_id': rid(), 'revision': 1, 'action': 'resign'})
        return client.post(base+'/actions', json=body).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(send, ['move', 'resign'])) == [200, 409]
    final = ok(host.get(base))['room']['match']
    assert final['revision'] == 2


def test_rematch_needs_both_swaps_colors_and_uses_a_new_match(world):
    _, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest)
    finished = ok(host.post(base+'/actions', json={'request_id': rid(), 'revision': 0, 'action': 'resign'}))
    assert finished['match']['winner'] == 2
    assert host.post(base+'/actions', json={'request_id': rid(), 'revision': 1, 'cell': 1}).status_code == 409
    waiting = ok(host.post(base+'/rematch', json={}))
    assert waiting['status'] == 'finished' and waiting['seats'][0]['rematch']
    again = ok(guest.post(base+'/rematch', json={}))
    assert again['status'] == 'playing' and again['match']['id'] != room['match']['id']
    assert [s['color'] for s in again['seats']] == [2, 1]
    assert again['match']['players'][0]['name'] == room['seats'][1]['nickname']
    fresh = again['match']['revision']
    assert fresh == finished['match']['revision'] + 1 and again['match']['moves'] == 0
    assert move(host, base, fresh, 112).status_code == 409 and ok(move(guest, base, fresh, 112))


def test_leaving_policies(world):
    _, _, player = world
    host, guest, third = player(), player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))
    base = f'/api/games/gomoku/rooms/{room["id"]}'
    ok(guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))
    assert ok(guest.post(base+'/leave', json={}))['status'] == 'closed'
    assert ok(host.get(base))['room']['seats'][1] is None
    ok(third.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))
    ok(host.post(base+'/leave', json={}))
    assert ok(third.get(base))['room']['closed_reason'] == 'host_left'
    base, _ = open_room(host, guest)
    left = ok(guest.post(base+'/leave', json={}))
    assert left['match']['winner'] == 1 and left['match']['reason'] == 'resign'
    assert host.post(base+'/rematch', json={}).status_code == 409
    assert guest.get('/api/games/gomoku/rooms/current').json() is None


def test_cannot_start_a_second_room_while_playing_and_local_games_survive(world):
    _, _, player = world
    host, guest = player(), player()
    local = ok(host.post('/api/games/gomoku/matches', json={'request_id': rid(), 'mode': 'local'}))
    open_room(host, guest)
    assert host.post('/api/games/gomoku/rooms', json={'request_id': rid()}).status_code == 409
    assert ok(host.get(f'/api/games/gomoku/matches/{local["id"]}'))['status'] == 'playing'
    assert ok(host.get('/api/games/gomoku/current?mode=local'))['id'] == local['id']


def test_reversi_online_game_to_completion_matches_on_both_screens(world):
    _, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest, 'reversi')
    seats = {1: host, 2: guest}
    state = room['match']
    passes = 0
    for _ in range(70):
        if state['status'] != 'playing':
            break
        state = ok(move(seats[state['turn']], base, state['revision'], state['legal_moves'][-1]))['match']
        passes += sum(1 for e in state['history'][-1:] if e['kind'] == 'pass')
    views = [ok(c.get(base))['room'] for c in (host, guest)]
    assert views[0]['match'] == views[1]['match'] and views[0]['status'] == 'finished'
    black, white = state['board'].count(1), state['board'].count(2)
    assert state['winner'] == (0 if black == white else 1 if black > white else 2)


def test_linking_another_device_revokes_the_old_session_for_every_room_endpoint(world):
    _, _, player = world
    host, guest, phone = player(), player(), player()
    base, room = open_room(host, guest)
    code = ok(host.post('/api/link-codes', json={}))['code']
    ok(phone.post('/api/link-codes/redeem', json={'code': code}))
    # The old browser session of the host account is revoked: it must lose every room route.
    for method, path, body in [('get', base, None), ('get', '/api/games/gomoku/rooms/current', None),
                               ('post', base+'/actions', {'request_id': rid(), 'revision': 0, 'cell': 112}),
                               ('post', base+'/ready', {'ready': True}), ('post', base+'/leave', {}),
                               ('post', base+'/rematch', {}),
                               ('post', '/api/games/gomoku/rooms/join', {'code': room['code']}),
                               ('post', '/api/games/gomoku/rooms', {'request_id': rid()})]:
        response = host.request(method, path, json=body)
        assert response.status_code == 401, (path, response.text)
    # The linked phone now is that account: it restores the same seat and can move.
    restored = ok(phone.get('/api/games/gomoku/rooms/current'))
    assert restored['id'] == room['id'] and restored['you'] == 0
    assert ok(move(phone, base, 0, 112))['match']['moves'] == 1


def test_reversi_online_auto_pass_keeps_the_same_player_on_turn(world):
    app, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest, 'reversi')
    # Rewrite the stored match into a position where white has no reply after black plays a1.
    from backend.board_rooms import ROOMS
    board = [0]*64
    for cell, color in {1: 2, 2: 1, 5: 2, 30: 2, 39: 1}.items():
        board[cell] = color
    stored_record(app, ROOMS, room['id'], lambda stored: stored['match'].update(board=board))
    after = ok(move(host, base, 0, 0))['match']
    assert after['history'][-1]['kind'] == 'pass' and after['history'][-1]['player'] == 2
    assert after['status'] == 'playing' and after['turn'] == 1 and after['legal_moves'] == [21]
    # White was skipped: white cannot move, and cannot claim a timeout against black's fresh turn.
    assert move(guest, base, after['revision'], 21).status_code == 409
    assert guest.post(base+'/actions', json={'request_id': rid(), 'revision': after['revision'],
                                             'action': 'claim'}).status_code == 409
    assert ok(move(host, base, after['revision'], 21))['match']['revision'] == after['revision'] + 1
    seen = ok(guest.get(base))['room']['match']
    assert seen['history'][:len(after['history'])] == after['history']




def test_rematch_archives_the_finished_match_server_side_only(world):
    app, _, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest)
    ok(move(host, base, 0, 112))
    ended = ok(guest.post(base+'/actions', json={'request_id': rid(), 'revision': 1, 'action': 'resign'}))
    ok(host.post(base+'/rematch', json={}))
    again = ok(guest.post(base+'/rematch', json={}))
    archived = stored_record(app, 'board_room_matches', room['match']['id'])
    assert archived['room'] == room['id'] and archived['game'] == 'gomoku'
    assert archived['state'] == ended['match'] and archived['state']['board'][112] == 1
    assert len(archived['devices']) == 2
    text = json.dumps(again)
    assert all(device not in text for device in archived['devices'])
    assert again['match']['board'].count(0) == 225


def test_leave_after_finish_then_both_leave_closes_room_and_frees_accounts(world):
    _, _, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(host.post(base+'/actions', json={'request_id': rid(), 'revision': 0, 'action': 'resign'}))
    left = ok(host.post(base+'/leave', json={}))
    assert left['status'] == 'finished' and left['seats'][0]['left'] and not left['seats'][0]['online']
    assert host.get('/api/games/gomoku/rooms/current').json() is None
    assert guest.post(base+'/rematch', json={}).status_code == 409
    assert ok(guest.get('/api/games/gomoku/rooms/current'))['seats'][0]['left']
    closed = ok(guest.post(base+'/leave', json={}))
    assert closed['status'] == 'closed' and closed['closed_reason'] == 'left'
    assert guest.get('/api/games/gomoku/rooms/current').json() is None
    ok(guest.post('/api/games/gomoku/rooms', json={'request_id': rid()}))


def test_join_while_playing_elsewhere_is_409_and_other_game_kind_is_independent(world):
    _, _, player = world
    host, guest, other = player(), player(), player()
    open_room(host, guest)
    room = ok(other.post('/api/games/gomoku/rooms', json={'request_id': rid()}))
    response = guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']})
    assert response.status_code == 409
    assert ok(other.get(f'/api/games/gomoku/rooms/{room["id"]}'))['room']['seats'][1] is None
    # A reversi room is a different game kind: not blocked by the live gomoku match.
    reversi = ok(other.post('/api/games/reversi/rooms', json={'request_id': rid()}))
    assert ok(guest.post('/api/games/reversi/rooms/join', json={'code': reversi['code']}))['you'] == 1
    # And the gomoku room code is not usable from the reversi route.
    assert guest.post('/api/games/reversi/rooms/join', json={'code': room['code']}).status_code in (404, 409)


def test_expired_finished_room_clears_pointer_on_any_mutation_and_frees_a_new_room(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(host.post(base+'/actions', json={'request_id': rid(), 'revision': 0, 'action': 'resign'}))
    clock.now += FINISHED_TTL + 1
    closed = ok(guest.post(base+'/rematch', json={}))
    assert closed['status'] == 'closed' and closed['closed_reason'] == 'expired'
    # The guest's pointer was dropped in the same transaction; a later rematch is still a closed view.
    assert ok(guest.post(base+'/rematch', json={}))['status'] == 'closed'
    assert guest.get('/api/games/gomoku/rooms/current').json() is None
    assert host.get('/api/games/gomoku/rooms/current').json() is None
    ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))


def test_presence_is_not_written_for_a_closed_room(world):
    _, clock, player = world
    host, guest = player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': rid()}))
    base = f'/api/games/gomoku/rooms/{room["id"]}'
    ok(guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))
    ok(host.post(base+'/leave', json={}))
    closed = ok(guest.get(base))['room']
    clock.now += PRESENCE_WRITE + 1
    again = ok(guest.get(base, params={'since': closed['revision']}))
    assert again['changed'] is False and again['revision'] == closed['revision']


def test_stale_action_from_previous_match_cannot_land_in_the_rematch(world):
    _, _, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(move(host, base, 0, 112))
    ok(move(guest, base, 1, 113))
    ok(host.post(base+'/actions', json={'request_id': rid(), 'revision': 2, 'action': 'resign'}))
    ok(host.post(base+'/rematch', json={}))
    again = ok(guest.post(base+'/rematch', json={}))
    assert again['seats'][1]['color'] == 1  # guest is now black
    # A move the guest prepared against old revision 0..3 is rejected, not applied to the new board.
    for stale in range(again['match']['revision']):
        assert move(guest, base, stale, 50).status_code == 409
    assert ok(guest.get(base))['room']['match']['moves'] == 0


# --- Turn limit: 1 minute while connected, 5 minutes for a turn with an observed disconnect ---

def keep_alive(clock, client, base, until, step=5):
    """The player polls every `step` seconds (FE polls on its own turn too) until `until`."""
    while clock.now < until:
        clock.now = min(clock.now + step, until)
        ok(client.get(base))


def claim(client, base, revision, request_id=None):
    return client.post(base+'/actions', json={'request_id': request_id or rid(), 'revision': revision,
                                              'action': 'claim'})


def test_turn_constants():
    assert (TURN_IDLE, TURN_IDLE_DISCONNECTED, TURN_GRACE, PRESENCE_ONLINE_PLAYING) == (60, 300, 5, 25)


def test_connected_player_loses_on_claim_at_60s_not_59s(world):
    _, clock, player = world
    host, guest = player(), player()
    base, room = open_room(host, guest)
    start = clock.now
    assert room['turn_deadline'] == start + 60 and room['turn_grace'] is False
    keep_alive(clock, host, base, start + 59)
    assert claim(guest, base, 0).status_code == 409
    keep_alive(clock, host, base, start + 60)
    request_id = rid()
    won = ok(claim(guest, base, 0, request_id))
    assert won['status'] == 'finished' and won['match']['winner'] == 2 and won['match']['reason'] == 'timeout'
    # FE auto-claim retry with the same request_id: same result, nothing re-applied.
    assert ok(claim(guest, base, 0, request_id))['match'] == won['match']
    assert ok(host.get(base))['room']['match'] == won['match']


def test_connected_at_deadline_lazy_settles_after_65s_without_any_claim(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(move(host, base, 0, 112))                 # guest (white) is now on turn
    start = clock.now
    keep_alive(clock, guest, base, start + 60)   # guest seen at the deadline, then goes quiet
    clock.now = start + TURN_IDLE + TURN_GRACE   # exactly 65 s: not yet settled
    assert ok(host.get(base))['room']['status'] == 'playing'
    clock.now = start + 66
    seen = ok(host.get(base, params={'since': 0}))
    settled = seen['room']['match']
    assert seen['room']['status'] == 'finished' and settled['winner'] == 1 and settled['reason'] == 'timeout'
    assert settled['revision'] == 2 and seen['room']['turn_deadline'] is None
    restored = ok(guest.get('/api/games/gomoku/rooms/current'))
    assert restored['match'] == settled and restored['revision'] == seen['room']['revision']
    clock.now += 30
    assert ok(guest.get(base, params={'since': seen['room']['revision']}))['changed'] is False
    assert move(guest, base, 1, 113).status_code == 409             # late move refused
    assert ok(claim(host, base, 1))['match'] == settled            # late winner claim: same result
    assert claim(guest, base, 2).status_code == 409                # loser cannot claim
    ok(host.post(base+'/rematch', json={}))
    again = ok(guest.post(base+'/rematch', json={}))
    assert again['status'] == 'playing' and again['turn_grace'] is False


def test_disconnect_at_50s_is_not_a_one_minute_loss(world):
    """Detection lags up to 25 s: a drop at 50 s is only provable at 75 s+. Until then the 1-minute
    result is withheld because the player on turn was never seen at/after the 60 s deadline."""
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    start = clock.now
    keep_alive(clock, host, base, start + 50)    # host (black, on turn) last seen at 50 s
    keep_alive(clock, guest, base, start + 60)   # the opponent keeps polling
    assert claim(guest, base, 0).status_code == 409                 # 60 s: connection not confirmed
    clock.now = start + 70                                          # 65-75 s: no lazy settlement either
    view = ok(guest.get(base))['room']
    assert view['status'] == 'playing' and view['turn_grace'] is False and view['turn_deadline'] == start + 60
    clock.now = start + 75                                          # 25 s since last seen: not yet "over"
    assert claim(guest, base, 0).status_code == 409
    assert ok(guest.get(base))['room']['turn_grace'] is False
    clock.now = start + 76
    poll = ok(guest.get(base, params={'since': view['revision']}))
    assert poll['changed'] is True and poll['opponent_online'] is False
    assert poll['room']['turn_grace'] is True and poll['room']['turn_deadline'] == start + 300
    assert poll['room']['match']['revision'] == 0                   # the board itself did not change
    clock.now = start + 299
    assert claim(guest, base, 0).status_code == 409
    clock.now = start + 300
    won = ok(claim(guest, base, 0))
    assert won['match']['winner'] == 2 and won['match']['reason'] == 'timeout'


def test_disconnected_turn_is_settled_by_the_server_after_305s(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    start = clock.now
    clock.now = start + 30                       # nobody polled; host silent for 30 s
    marked = ok(guest.get(base))['room']
    assert marked['turn_grace'] is True and marked['turn_deadline'] == start + 300
    clock.now = start + 305
    assert ok(guest.get(base))['room']['status'] == 'playing'
    clock.now = start + 306
    done = ok(host.get(base))['room']            # even the returning loser's own read settles it
    assert done['status'] == 'finished' and done['match']['winner'] == 2 and done['match']['reason'] == 'timeout'
    assert ok(guest.get(base))['room']['match'] == done['match']


def test_reconnect_keeps_five_minutes_and_a_move_resets_the_mark(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    ok(move(host, base, 0, 112))                 # guest on turn
    start = clock.now
    # Guest vanishes for 40 s and nobody observes it; the gap is still recorded on return,
    # because observation runs before the returning poll refreshes presence.
    clock.now = start + 40
    back = ok(guest.get(base))['room']
    assert back['turn_grace'] is True and back['turn_deadline'] == start + 300
    while clock.now < start + 250:               # both online; guest back but not moving yet
        clock.now += 5
        ok(guest.get(base))
        ok(host.get(base))
        if clock.now == start + 200:
            assert claim(host, base, 1).status_code == 409   # 5 minutes stay after reconnecting
    assert back['seats'][1]['online']
    moved = ok(move(guest, base, 1, 113))        # moves within 5 minutes: play continues normally
    assert moved['status'] == 'playing' and moved['match']['turn'] == 1
    assert moved['turn_grace'] is False and moved['turn_deadline'] == clock.now + 60
    # Next turn uses the 1-minute rule again (host is connected and confirmed at its deadline).
    turn = clock.now
    keep_alive(clock, host, base, turn + 60)
    assert ok(claim(guest, base, 2))['match']['winner'] == 2


def test_returning_player_keeps_five_minutes_when_not_moving(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    start = clock.now
    clock.now = start + 26
    assert ok(guest.get(base))['room']['turn_grace'] is True
    keep_alive(clock, host, base, start + 299)   # host returns and stays connected, never moves
    assert claim(guest, base, 0).status_code == 409
    keep_alive(clock, host, base, start + 300)
    assert ok(claim(guest, base, 0))['match']['reason'] == 'timeout'


def test_claim_at_60s_racing_a_move_commits_exactly_one(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    keep_alive(clock, host, base, clock.now + TURN_IDLE)

    def send(kind):
        return claim(guest, base, 0).status_code if kind == 'claim' else move(host, base, 0, 112).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(send, ['claim', 'move'])) == [200, 409]
    views = [ok(c.get(base))['room'] for c in (host, guest)]
    assert views[0]['match'] == views[1]['match'] and views[0]['match']['revision'] == 1


def test_claim_and_lazy_settlement_overlapping_apply_once(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    start = clock.now
    keep_alive(clock, host, base, start + 60)
    clock.now = start + 66

    def send(kind):
        return claim(guest, base, 0).status_code if kind == 'claim' else host.get(base).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(send, ['claim', 'poll'])) == [200, 200]
    views = [ok(c.get(base))['room'] for c in (host, guest)]
    assert views[0]['match'] == views[1]['match']
    assert views[0]['match']['revision'] == 1 and views[0]['match']['winner'] == 2


def test_presence_during_a_match_uses_10s_writes_and_25s_online(world):
    _, clock, player = world
    host, guest = player(), player()
    base, _ = open_room(host, guest)
    keep_alive(clock, guest, base, clock.now + 20, step=10)
    clock.now += 25
    assert ok(host.get(base))['opponent_online'] is True
    clock.now += 1
    assert ok(host.get(base))['opponent_online'] is False
