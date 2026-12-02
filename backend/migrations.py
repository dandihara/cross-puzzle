"""Transactional, lossless migration of the early pre-game-namespace prototype schema."""
import sqlite3


def migrate(conn: sqlite3.Connection) -> None:
    version = conn.execute('PRAGMA user_version').fetchone()[0]
    if version > 4:
        raise RuntimeError('Database schema is newer than this application; do not downgrade.')
    device_columns = {row[1] for row in conn.execute('PRAGMA table_info(devices)')}
    if 'onboarding_complete' not in device_columns:
        # Existing accounts keep their look and bypass first-visit setup.
        conn.execute('ALTER TABLE devices ADD COLUMN onboarding_complete INTEGER NOT NULL DEFAULT 1')
    for name, default in [('avatar', 'tiger'), ('frame', 'blue'), ('gender', 'male'),
                          ('hair', 'short'), ('outfit', 'basic'), ('bottom', 'navy-shorts'),
                          ('shoes', 'white-sneakers'), ('hat', 'none'), ('hair_color', 'natural'),
                          ('eyewear', 'none'), ('neckwear', 'none'), ('gloves', 'none'), ('held', 'none')]:
        if name not in device_columns:
            conn.execute(f"ALTER TABLE devices ADD COLUMN {name} TEXT NOT NULL DEFAULT '{default}'")
    for name, fields, key in [
        ('progress', ('device TEXT NOT NULL REFERENCES devices(id), day TEXT NOT NULL, '
         'revision INTEGER NOT NULL, state TEXT NOT NULL'), ['device', 'game', 'day']),
        ('actions', ('device TEXT NOT NULL REFERENCES devices(id), day TEXT NOT NULL, '
         'request_id TEXT NOT NULL, payload TEXT NOT NULL'), ['device', 'game', 'day', 'request_id']),
    ]:
        columns = list(conn.execute(f'PRAGMA table_info({name})'))
        primary = [row[1] for row in sorted(columns, key=lambda r: r[5]) if row[5]]
        names = [row[1] for row in columns]
        if 'game' in names and primary == key:
            continue
        required = ['device', 'day', 'revision', 'state'] if name == 'progress' else [
            'device', 'day', 'request_id', 'payload']
        if not set(required).issubset(names):
            raise RuntimeError(f'Unrecognized {name} schema; preserve the DB and inspect manually.')
        conn.execute(f'ALTER TABLE {name} RENAME TO {name}_legacy_v0')
        conn.execute(f"CREATE TABLE {name} ({fields},game TEXT NOT NULL DEFAULT 'crossword',"
                     f"PRIMARY KEY({','.join(key)}))")
        data_columns = ','.join(required)
        game_value = "COALESCE(game,'crossword')" if 'game' in names else "'crossword'"
        conn.execute(f'INSERT INTO {name}({data_columns},game) '
                     f'SELECT {data_columns},{game_value} FROM {name}_legacy_v0')
        conn.execute(f'DROP TABLE {name}_legacy_v0')
    conn.execute('PRAGMA user_version=4')
