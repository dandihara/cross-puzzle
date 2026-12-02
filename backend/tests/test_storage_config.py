"""Preview configuration must select isolated data without changing production defaults."""
from unittest.mock import MagicMock

import pytest

from backend.firestore_store import configured_store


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
