import sqlite3
from datetime import date

from fastapi.testclient import TestClient

from backend.game import board
from backend.main import create_app, digest
from backend.models import Progress


def test_legacy_database_preserves_profile_progress_and_actions(tmp_path):
    path = tmp_path / 'legacy.sqlite3'
    state = Progress(revision=4, score=1234, logs=['[알림] 기존 기록'])
    with sqlite3.connect(path) as conn:
        conn.executescript('''
            CREATE TABLE devices(id TEXT PRIMARY KEY,nickname TEXT NOT NULL,created REAL NOT NULL);
            CREATE TABLE sessions(hash TEXT PRIMARY KEY,device TEXT NOT NULL,expires REAL NOT NULL);
            CREATE TABLE progress(device TEXT NOT NULL,day TEXT NOT NULL,revision INTEGER NOT NULL,
                                  state TEXT NOT NULL,PRIMARY KEY(device,day));
            CREATE TABLE actions(device TEXT NOT NULL,day TEXT NOT NULL,request_id TEXT NOT NULL,
                                 payload TEXT NOT NULL,PRIMARY KEY(device,day,request_id));
        ''')
        conn.execute('INSERT INTO devices VALUES(?,?,?)', ('legacy', '기존친구', 10))
        conn.execute('INSERT INTO sessions VALUES(?,?,?)', (digest('legacy-token'), 'legacy', 100000))
        conn.execute('INSERT INTO progress VALUES(?,?,?,?)',
                     ('legacy', '2026-11-30', 4, state.model_dump_json()))
        conn.execute('INSERT INTO actions VALUES(?,?,?,?)',
                     ('legacy', '2026-11-30', 'old-request', 'old-fingerprint'))
    app = create_app(path, 'http://testserver')
    app.state.today = lambda: date(2026, 11, 30)
    app.state.clock = lambda: 1000
    with TestClient(app, headers={'origin': 'http://testserver'},
                    cookies={'natmal_session': 'legacy-token'}) as c:
        profile = c.get('/api/me').json()
        assert profile['nickname'] == '기존친구' and profile['gender'] == 'male'
        assert profile['hair'] == 'short' and profile['outfit'] == 'basic'
        progress = c.get('/api/games/crossword/progress/2026-11-30').json()
        assert progress['revision'] == 4 and progress['score'] == 1234
        word = board(date(2026, 11, 30))[0]
        result = c.put('/api/games/crossword/progress/2026-11-30', json={
            'revision': 4, 'request_id': 'after-migration', 'action': 'submit',
            'word_id': word['id'], 'guess': word['answer'],
        })
        assert result.status_code == 200, result.text
        assert result.json()['score'] == 1234 + len(word['answer'])*400
    create_app(path, 'http://testserver')  # Idempotent second startup.
    with sqlite3.connect(path) as conn:
        assert conn.execute("SELECT avatar FROM devices WHERE id='legacy'").fetchone()[0] == 'tiger'
        assert conn.execute("SELECT payload FROM actions WHERE request_id='old-request' "
                            "AND game='crossword'").fetchone()[0] == 'old-fingerprint'
        # Another game's same date/request id must not collide with crossword.
        conn.execute('INSERT INTO progress VALUES(?,?,?,?,?)',
                     ('legacy', '2026-11-30', 1, '{}', 'gomoku'))
        conn.execute('INSERT INTO actions VALUES(?,?,?,?,?)',
                     ('legacy', '2026-11-30', 'old-request', 'other-game', 'gomoku'))
        assert conn.execute('SELECT COUNT(*) FROM progress').fetchone()[0] == 2
        assert conn.execute('PRAGMA user_version').fetchone()[0] == 4
