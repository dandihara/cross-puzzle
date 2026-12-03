"""Online rooms through the real Firestore application wiring, on an in-memory transactional store.

The emulator suite (test_firestore.py) remains the authority for the real client. This contract test
runs everywhere: same create_app, identify, authenticated rate limits and staged UnitOfWork writes,
plus Firestore value-shape checks and per-request read/write counts for the cost report.
"""
import copy
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from backend.firestore_app import create_app
from backend.firestore_store import FirestoreStore

ORIGIN = 'http://testserver'


def firestore_value(value, inside_array=False):
    if isinstance(value, dict):
        assert all(isinstance(k, str) for k in value), 'Firestore map keys must be strings'
        for item in value.values():
            firestore_value(item)
    elif isinstance(value, list):
        assert not inside_array, 'Firestore cannot store an array directly inside an array'
        for item in value:
            firestore_value(item, True)
    else:
        assert value is None or isinstance(value, (str, int, float, bool))


class MemoryWork:
    def __init__(self, store):
        self.store, self.writes = store, {}

    def get(self, table, key):
        if (table, key) in self.writes:
            return copy.deepcopy(self.writes[table, key])
        self.store.reads += 1
        return copy.deepcopy(self.store.data.get((table, key)))

    def set(self, table, key, value):
        firestore_value(value)
        self.writes[table, key] = copy.deepcopy(value)

    def delete(self, table, key):
        self.writes[table, key] = None


class MemoryStore(FirestoreStore):
    def __init__(self):  # deliberately skips the real client
        self.data, self.lock, self.reads, self.writes = {}, threading.Lock(), 0, 0

    def run(self, callback):
        with self.lock:  # serializable, like a Firestore transaction that retried to success
            work = MemoryWork(self)
            result = callback(work)
            for pair, value in work.writes.items():
                self.writes += 1
                if value is None:
                    self.data.pop(pair, None)
                else:
                    self.data[pair] = value
            return result


@pytest.fixture
def setup():
    store = MemoryStore()
    app = create_app(store, ORIGIN)
    clients = []

    def player():
        client = TestClient(app, headers={'origin': ORIGIN})
        client.__enter__()
        client.post('/api/devices', json={}).raise_for_status()
        clients.append(client)
        return client
    yield store, player
    for client in clients:
        client.__exit__(None, None, None)


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


def test_firestore_room_flow_race_forgery_and_costs(setup):
    store, player = setup
    host, guest, third = player(), player(), player()
    room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': str(uuid.uuid4())}))
    base = f'/api/games/gomoku/rooms/{room["id"]}'

    def join(client):
        return client.post('/api/games/gomoku/rooms/join', json={'code': room['code']}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(join, [guest, third])) == [200, 409]
    seated = guest if ok(host.get(base))['room']['seats'][1]['nickname'] == ok(guest.get('/api/me'))['nickname'] else third
    ok(host.post(base+'/ready', json={'ready': True}))
    started = ok(seated.post(base+'/ready', json={'ready': True}))
    assert started['status'] == 'playing'
    assert seated.post(base+'/actions', json={'request_id': str(uuid.uuid4()), 'revision': 0,
                                              'cell': 112, 'player': 1}).status_code == 422
    request_id = str(uuid.uuid4())
    for _ in range(2):
        assert ok(host.post(base+'/actions', json={'request_id': request_id, 'revision': 0, 'cell': 112}))['match']['moves'] == 1

    # Cost of one unchanged poll: session + device + room reads; no write inside the presence window.
    revision = ok(host.get(base))['revision']
    store.reads = store.writes = 0
    quiet = ok(host.get(base, params={'since': revision}))
    assert quiet['changed'] is False
    assert (store.reads, store.writes) == (3, 0)

    # One accepted move: rate-limit transaction + room transaction.
    store.reads = store.writes = 0
    ok(seated.post(base+'/actions', json={'request_id': str(uuid.uuid4()), 'revision': 1, 'cell': 113}))
    print(f'move reads={store.reads} writes={store.writes}')
    assert store.reads <= 10 and store.writes <= 4


def test_firestore_room_pointer_does_not_touch_single_device_games(setup):
    store, player = setup
    host, guest = player(), player()
    local = ok(host.post('/api/games/reversi/matches', json={'request_id': str(uuid.uuid4()), 'mode': 'local'}))
    room = ok(host.post('/api/games/reversi/rooms', json={'request_id': str(uuid.uuid4())}))
    ok(guest.post('/api/games/reversi/rooms/join', json={'code': room['code']}))
    assert ok(host.get('/api/games/reversi/current?mode=local'))['id'] == local['id']
    assert ok(host.get('/api/games/reversi/rooms/current'))['id'] == room['id']
    tables = {table for table, _ in store.data}
    assert {'board_rooms', 'board_room_codes', 'board_room_members'} <= tables


def test_firestore_local_match_custom_names_and_ai_rejection(setup):
    _, player = setup
    client = player()
    base = '/api/games/reversi/matches'
    body = {'request_id': str(uuid.uuid4()), 'mode': 'local', 'black_name': '엄마', 'white_name': 'Dad2'}
    named = ok(client.post(base, json=body))
    assert [p['name'] for p in named['players']] == ['엄마', 'Dad2']
    assert ok(client.post(base, json=body))['id'] == named['id']
    assert client.post(base, json={**body, 'white_name': '아빠'}).status_code == 409
    assert client.post(base, json={**body, 'request_id': str(uuid.uuid4()), 'black_name': '병신'}).status_code == 422
    assert client.post(base, json={'request_id': str(uuid.uuid4()), 'mode': 'ai',
                                   'black_name': '엄마'}).status_code == 422


def test_firestore_turn_limits_connected_and_disconnected(setup):
    _, player = setup
    host, guest = player(), player()
    clock = {'now': 2_000_000.0}
    host.app.state.clock = lambda: clock['now']

    def start_room():
        room = ok(host.post('/api/games/gomoku/rooms', json={'request_id': str(uuid.uuid4())}))
        base = f'/api/games/gomoku/rooms/{room["id"]}'
        ok(guest.post('/api/games/gomoku/rooms/join', json={'code': room['code']}))
        ok(host.post(base+'/ready', json={'ready': True}))
        ok(guest.post(base+'/ready', json={'ready': True}))
        return base, clock['now']

    def claim(revision=0):
        return guest.post(base+'/actions', json={'request_id': str(uuid.uuid4()), 'revision': revision,
                                                 'action': 'claim'})
    # Connected: host (on turn) polls every 5 s -> 59 s refused, 60 s wins.
    base, start = start_room()
    while clock['now'] < start + 60:
        clock['now'] += 5
        ok(host.get(base))
        if clock['now'] == start + 55:
            assert claim().status_code == 409
    won = ok(claim())
    assert won['match']['reason'] == 'timeout' and won['match']['winner'] == 2
    ok(host.post(base+'/leave', json={}))
    ok(guest.post(base+'/leave', json={}))
    # Disconnected: host silent; the mark is stored in the room document and the server settles at 305 s+.
    base, start = start_room()
    clock['now'] = start + 30
    marked = ok(guest.get(base))['room']
    assert marked['turn_grace'] is True and marked['turn_deadline'] == start + 300
    clock['now'] = start + 300
    ok(host.get(base))                           # host returns: still 5 minutes, no reset
    assert ok(guest.get(base))['room']['turn_grace'] is True
    clock['now'] = start + 306
    seen = ok(guest.get(base))['room']
    assert seen['status'] == 'finished' and seen['match']['reason'] == 'timeout' and seen['match']['winner'] == 2
    late = ok(claim())
    assert late['match'] == seen['match'] and ok(host.get(base))['room']['match']['revision'] == 1
