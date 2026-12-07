"""Deployment origin is server configuration, never a request-header decision."""
import importlib.util
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from backend.firestore_app import configured_origin, create_app
from backend.tests.test_board_rooms_firestore_contract import MemoryStore


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    for key in ('APP_ORIGIN', 'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'FIRESTORE_NAMESPACE'):
        monkeypatch.delenv(key, raising=False)


def entrypoint():
    path = Path(__file__).resolve().parents[2]/'api/index.py'
    spec = importlib.util.spec_from_file_location('preview_test_entrypoint', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.app


@pytest.mark.parametrize('host', [None, '', 'https://qa.vercel.app', 'qa.vercel.app/',
    'qa.vercel.app:443', 'qa.vercel.app.evil.test', 'qa.evil.test', '*.vercel.app',
    'a.b.vercel.app', 'qa@valid.vercel.app', 'qa.vercel.app,evil.test',
    'qa.vercel.app\n', ' qa.vercel.app', '-qa.vercel.app', 'qa-.vercel.app',
    'a'*64+'.vercel.app', 'vercel.app'])
def test_invalid_preview_host_fails_before_storage(monkeypatch, host):
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    if host is not None:
        monkeypatch.setenv('VERCEL_URL', host)
    factory = MagicMock()
    monkeypatch.setattr('backend.firestore_app.configured_store', factory)
    with pytest.raises(RuntimeError, match='single valid VERCEL_URL'):
        entrypoint()
    factory.assert_not_called()


@pytest.mark.parametrize('environment', [None, 'production', 'development'])
def test_url_never_supplies_non_preview_origin(monkeypatch, environment):
    if environment:
        monkeypatch.setenv('VERCEL_ENV', environment)
    monkeypatch.setenv('VERCEL_URL', 'qa.vercel.app')
    with pytest.raises(RuntimeError, match='APP_ORIGIN must'):
        configured_origin()


def test_explicit_origin_precedence_is_unchanged(monkeypatch):
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    monkeypatch.setenv('VERCEL_URL', 'invalid-host')
    monkeypatch.setenv('APP_ORIGIN', 'https://explicit.example/')
    assert configured_origin() == 'https://explicit.example'
    assert configured_origin('http://testserver/') == 'http://testserver'


def test_preview_asgi_origin_cookie_and_header_spoofing(monkeypatch):
    origin = 'https://cross-puzzle-qa-123.vercel.app'
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    monkeypatch.setenv('VERCEL_URL', 'cross-puzzle-qa-123.vercel.app')
    monkeypatch.setattr('backend.firestore_app.configured_store', lambda: MemoryStore())
    app = entrypoint()
    assert app.state.origin == origin
    with TestClient(app, base_url=origin) as client:
        response = client.post('/api/devices', json={}, headers={'origin': origin})
        assert response.status_code == 200
        assert 'Secure' in response.headers['set-cookie']
        for headers in (
            {'origin': 'https://evil.example', 'host': 'cross-puzzle-qa-123.vercel.app'},
            {'origin': 'https://evil.example', 'x-forwarded-host': 'cross-puzzle-qa-123.vercel.app'},
            {'host': 'cross-puzzle-qa-123.vercel.app'},
        ):
            assert client.post('/api/devices', json={}, headers=headers).status_code == 403
        assert app.state.origin == origin


def test_url_fallback_keeps_namespace_guard_before_client_creation(monkeypatch):
    monkeypatch.setenv('VERCEL_ENV', 'preview')
    monkeypatch.setenv('VERCEL_URL', 'qa.vercel.app')
    client_factory = MagicMock()
    monkeypatch.setattr('backend.firestore_store.firestore.Client', client_factory)
    for namespace in (None, 'cross_puzzle_v1'):
        if namespace:
            monkeypatch.setenv('FIRESTORE_NAMESPACE', namespace)
        with pytest.raises(RuntimeError, match='Preview requires an explicit cross_puzzle_test_'):
            create_app()
    client_factory.assert_not_called()
