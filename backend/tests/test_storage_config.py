"""Preview configuration must select isolated data without changing production defaults."""
import copy
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from backend.firestore_store import configured_store


@pytest.fixture(autouse=True)
def isolated_config(monkeypatch):
    for key in ('VERCEL', 'VERCEL_ENV', 'FIREBASE_SERVICE_ACCOUNT_JSON',
                'GOOGLE_APPLICATION_CREDENTIALS', 'FIRESTORE_NAMESPACE'):
        monkeypatch.delenv(key, raising=False)


@pytest.mark.parametrize('namespace', [None, 'cross_puzzle_test_preview_20261202'])
def test_storage_namespace_preserves_production_default_and_isolates_preview(monkeypatch, namespace):
    monkeypatch.setenv('FIREBASE_PROJECT_ID', 'demo-cross-puzzle')
    monkeypatch.setenv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8088')
    if namespace is None:
        monkeypatch.delenv('FIRESTORE_NAMESPACE', raising=False)
    else:
        monkeypatch.setenv('FIRESTORE_NAMESPACE', namespace)
    client = MagicMock()
    monkeypatch.setattr('backend.firestore_store.firestore.Client', lambda **kwargs: client)
    store = configured_store()
    client.collection.assert_called_once_with(namespace or 'cross_puzzle_v1')
    assert store.root is client.collection.return_value.document.return_value


def test_storage_rejects_namespace_outside_this_project(monkeypatch):
    monkeypatch.setenv('FIREBASE_PROJECT_ID', 'demo-cross-puzzle')
    monkeypatch.setenv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8088')
    monkeypatch.setenv('FIRESTORE_NAMESPACE', 'other_application')
    client = MagicMock()
    monkeypatch.setattr('backend.firestore_store.firestore.Client', lambda **kwargs: client)
    with pytest.raises(ValueError, match='dedicated cross-puzzle namespace'):
        configured_store()
    client.collection.assert_not_called()


@pytest.mark.parametrize('emulator', [False, True])
@pytest.mark.parametrize('namespace', [
    None, '', 'cross_puzzle_v1', 'cross_puzzle_v2', 'other_application',
    'cross_puzzle_test_', ' cross_puzzle_test_qa', 'cross_puzzle_test_qa ',
    'cross_puzzle_test_qa/other', 'cross_puzzle_test_qa\n',
])
def test_preview_rejects_unsafe_namespace_before_credentials_or_client(
    monkeypatch, emulator, namespace,
):
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    monkeypatch.setenv('FIREBASE_PROJECT_ID', 'demo-cross-puzzle')
    monkeypatch.setenv('FIREBASE_SERVICE_ACCOUNT_JSON', 'not-a-credential')
    if emulator:
        monkeypatch.setenv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8088')
    else:
        monkeypatch.delenv('FIRESTORE_EMULATOR_HOST', raising=False)
    if namespace is not None:
        monkeypatch.setenv('FIRESTORE_NAMESPACE', namespace)
    client_factory, credential_factory = MagicMock(), MagicMock()
    monkeypatch.setattr('backend.firestore_store.firestore.Client', client_factory)
    monkeypatch.setattr(
        'backend.firestore_store.service_account.Credentials.from_service_account_info',
        credential_factory,
    )
    with pytest.raises(RuntimeError, match='Preview requires an explicit cross_puzzle_test_'):
        configured_store()
    client_factory.assert_not_called()
    credential_factory.assert_not_called()


@pytest.mark.parametrize('environment', [None, 'production', 'development'])
@pytest.mark.parametrize('namespace', [None, 'cross_puzzle_v1', 'cross_puzzle_test_local'])
def test_non_preview_defaults_and_explicit_namespaces_are_unchanged(
    monkeypatch, environment, namespace,
):
    if environment is not None:
        monkeypatch.setenv('VERCEL', '1')
        monkeypatch.setenv('VERCEL_ENV', environment)
    monkeypatch.setenv('FIREBASE_PROJECT_ID', 'demo-cross-puzzle')
    monkeypatch.delenv('FIRESTORE_EMULATOR_HOST', raising=False)
    if namespace is not None:
        monkeypatch.setenv('FIRESTORE_NAMESPACE', namespace)
    client = MagicMock()
    monkeypatch.setattr('backend.firestore_store.firestore.Client', lambda **kwargs: client)
    configured_store()
    client.collection.assert_called_once_with(namespace or 'cross_puzzle_v1')


@pytest.mark.parametrize('emulator', [False, True])
def test_preview_sessions_profiles_and_arcade_records_only_use_test_root(monkeypatch, emulator):
    """Exercise real app + UnitOfWork wiring with in-memory document/transaction doubles.

    No credentials or network client is created; this verifies routing, not real DB atomicity.
    """
    from backend.firestore_app import create_app

    namespace = 'cross_puzzle_test_arcade_d8391b7_guard'
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    monkeypatch.setenv('FIREBASE_PROJECT_ID', 'demo-cross-puzzle')
    monkeypatch.setenv('FIRESTORE_NAMESPACE', namespace)
    if emulator:
        monkeypatch.setenv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8088')
    else:
        monkeypatch.delenv('FIRESTORE_EMULATOR_HOST', raising=False)
    production_key = ('cross_puzzle_v1', 'arcade', 'devices', 'sentinel')
    records = {production_key: {'unchanged': True}}
    accesses = []

    class Reference:
        def __init__(self, path):
            self.path = path
            accesses.append(path)

        def collection(self, key):
            return Reference((*self.path, key))

        def document(self, key):
            return Reference((*self.path, key))

        def get(self, transaction):
            value = copy.deepcopy(records.get(self.path))
            return SimpleNamespace(exists=value is not None, to_dict=lambda: value)

    client, transaction = MagicMock(), MagicMock()
    client.collection.side_effect = lambda key: Reference((key,))
    client.transaction.return_value = transaction
    transaction.set.side_effect = lambda ref, value: records.__setitem__(ref.path, copy.deepcopy(value))
    transaction.delete.side_effect = lambda ref: records.pop(ref.path, None)
    monkeypatch.setattr('backend.firestore_store.firestore.Client', lambda **kwargs: client)
    monkeypatch.setattr('backend.firestore_store.firestore.transactional', lambda callback: callback)
    app = create_app(origin='http://testserver')
    app.state.clock = lambda: 1_000_000.0

    def ok(response):
        assert response.status_code == 200, response.text
        return response.json()

    with TestClient(app, headers={'origin': 'http://testserver'}) as player:
        profile = ok(player.post('/api/devices', json={}))
        ok(player.post('/api/me/onboarding', json={'gender': 'female', 'nickname': '테스트친구'}))
        ok(player.patch('/api/me', json={'hat': 'rat'}))
        assert ok(player.get('/api/me'))['device_id'] == profile['device_id']
        assert ok(player.get('/api/me'))['hat'] == 'rat'
        for game in ('honey', 'blocks', 'bricks'):
            base = '/api/arcade/' + game
            row = ok(player.post(base + '/runs', json={
                'request_id': str(uuid.uuid4()), 'input_mode': 'keyboard', 'ranked': True,
            }))
            body = {'sequence': 0, 'ticks': 2, 'inputs': [[0, 32, 500]], 'finish': True}
            path = base + '/runs/' + row['id']
            saved = ok(player.post(path + '/chunks', json=body))
            assert saved['ended']
            assert ok(player.get(path)) == saved
            assert ok(player.post(path + '/chunks', json=body)) == saved
            assert ok(player.get(base + '/summary'))['best'] == saved['state']['score']
            leaders = ok(player.get(base + '/leaders'))
            assert leaders['best'] == saved['state']['score']
            assert len(leaders['entries']) == 1 and leaders['entries'][0]['mine']
            assert not ok(player.get(base + '/leaders?input_mode=touch'))['entries']

    client.collection.assert_called_once_with(namespace)
    assert all(path[0] == namespace for path in accesses)
    assert all(path[:2] == (namespace, 'arcade') for path in accesses if len(path) >= 2)
    tables = {path[2] for path in records if path[0] == namespace}
    assert {'sessions', 'devices', 'limits', 'arcade_runs', 'arcade_creates',
            'arcade_profiles', 'arcade_leaders', 'arcade_bests'} <= tables
    assert records[production_key] == {'unchanged': True}
