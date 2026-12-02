import os
import sqlite3
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app


@pytest.fixture(params=['sqlite', 'firestore'])
def identity_app(request, tmp_path):
    if request.param == 'sqlite':
        return create_app(tmp_path/'new.sqlite3', 'http://testserver')
    if not os.getenv('FIRESTORE_EMULATOR_HOST'):
        pytest.skip('Requires the isolated Firestore emulator')
    assert os.environ['FIRESTORE_EMULATOR_HOST'] == '127.0.0.1:8088'
    from google.auth.credentials import AnonymousCredentials
    from google.cloud import firestore

    from backend.firestore_app import create_app as firestore_app
    from backend.firestore_store import FirestoreStore
    client = firestore.Client(project='demo-cross-puzzle', credentials=AnonymousCredentials())
    return firestore_app(FirestoreStore(client, 'cross_puzzle_test_onboarding_'+uuid.uuid4().hex), 'http://testserver')


def test_first_choice_is_persisted_and_replays_do_not_reset_later_cosmetics(identity_app):
    app = identity_app
    with TestClient(app, headers={'origin': 'http://testserver'}) as client:
        initial = client.post('/api/devices', json={}).json()
        assert initial['needs_onboarding'] is True
        assert client.post('/api/me/onboarding', json={'gender': 'female', 'nickname': '!'}).status_code == 422
        assert client.get('/api/me').json()['needs_onboarding'] is True
        chosen = client.post('/api/me/onboarding', json={'gender': 'female', 'nickname': '팝친구'}).json()
        assert chosen['needs_onboarding'] is False
        assert (chosen['gender'], chosen['hair'], chosen['outfit'], chosen['bottom'], chosen['shoes']) == (
            'female', 'bob', 'basic', 'navy-shorts', 'white-sneakers')
        assert chosen['device_id'] == initial['device_id']
        assert client.patch('/api/me', json={'nickname': '새친구', 'outfit': 'winter'}).status_code == 200
        replay = client.post('/api/me/onboarding', json={'gender': 'male', 'nickname': '다른이름'}).json()
        assert (replay['gender'], replay['nickname'], replay['outfit']) == ('female', '새친구', 'winter')
        assert client.post('/api/devices', json={}).json()['needs_onboarding'] is False


def test_existing_v3_account_keeps_its_identity_without_first_visit_setup(tmp_path):
    path = tmp_path/'legacy.sqlite3'
    create_app(path, 'http://testserver')
    with sqlite3.connect(path) as conn:
        conn.execute('INSERT INTO devices(id,nickname,created,gender,hair,outfit) VALUES(?,?,?,?,?,?)',
                     ('existing', '기존친구', 1, 'female', 'pony', 'winter'))
        # Simulate the pre-onboarding schema, with a real existing account.
        conn.execute('ALTER TABLE devices DROP COLUMN onboarding_complete')
        conn.execute('PRAGMA user_version=3')
    create_app(path, 'http://testserver')
    with sqlite3.connect(path) as conn:
        assert conn.execute('SELECT onboarding_complete,gender,hair,outfit FROM devices').fetchone() == (
            1, 'female', 'pony', 'winter')
        assert conn.execute('PRAGMA user_version').fetchone()[0] == 4
