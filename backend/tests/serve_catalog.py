"""Browser QA server, restricted to a disposable demo Firestore emulator namespace."""
import os
import uuid
from datetime import date

import uvicorn

from backend.catalog import bootstrap
from backend.firestore_app import create_app
from backend.firestore_store import FirestoreStore, configured_store

if __name__ == '__main__':
    assert os.environ.get('FIRESTORE_EMULATOR_HOST') == '127.0.0.1:8088'
    assert os.environ.get('FIREBASE_PROJECT_ID') == 'demo-cross-puzzle'
    base = configured_store()
    store = FirestoreStore(base.client, 'cross_puzzle_test_browser_'+uuid.uuid4().hex)
    port = int(os.getenv('QA_PORT', '8896'))
    app = create_app(store, f'http://127.0.0.1:{port}')
    bootstrap(store, date(2026, 12, 3), True)
    app.state.today = lambda: date(2026, 12, 3)
    uvicorn.run(app, host='127.0.0.1', port=port)
