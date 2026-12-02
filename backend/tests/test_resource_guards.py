from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.firestore_store import FirestoreStore, digest


def test_malformed_tokens_read_no_session_document():
    store = object.__new__(FirestoreStore)
    class NoReads:
        def get(self, *args):
            pytest.fail('Malformed token reached a document read')
    for token in ['', 'legacy-token', 'x'*42, 'x'*44, '/'*43, '한'*43]:
        with pytest.raises(HTTPException) as result:
            store.identify(NoReads(), token, 1000)
        assert result.value.status_code == 401


def test_rate_device_block_does_not_stage_ip_write_and_future_bucket_stays_blocked():
    store = object.__new__(FirestoreStore)
    ip = digest('ip:qa-local')
    device = digest('device:qa-device')
    records = {
        digest(f'action:{ip}'): {'bucket': 16, 'count': 2},
        digest(f'action:{device}'): {'bucket': 16, 'count': 5},
    }
    class Work:
        def get(self, table, key):
            assert table == 'limits'
            return records.get(key)
        def set(self, *args):
            pytest.fail('Rejected rate check staged a write')
    store.run = lambda callback: callback(Work())
    request = SimpleNamespace(client=SimpleNamespace(host='qa-local'))
    for now, retry in [(1000, '20'), (959, '61')]:
        with pytest.raises(HTTPException) as result:
            store.rate(request, 'action', 5, 60, now, 'qa-device')
        assert result.value.status_code == 429
        assert result.value.headers['Retry-After'] == retry
