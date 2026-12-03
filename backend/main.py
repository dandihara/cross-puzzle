import hashlib
import os
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.board_api import register_board_routes
from backend.game import apply, nickname_problem, normalize, public_puzzle, tick
from backend.migrations import migrate
from backend.models import (
    Action,
    LinkCode,
    Onboarding,
    Profile,
    ProfileUpdate,
    Progress,
    Puzzle,
    Redeem,
)

COOKIE = 'natmal_session'
KST = timezone(timedelta(hours=9))
SESSION_TTL = 365 * 86400
ROOT = Path(__file__).resolve().parents[1]


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def create_app(db_path: str | Path | None = None, origin: str | None = None) -> FastAPI:
    app = FastAPI(title='PLAYPOP API', version='0.1.0', docs_url=None, redoc_url=None)
    app.state.clock = time.time
    app.state.today = lambda: datetime.now(KST).date()
    app.state.db_path = str(db_path or os.getenv('NATMAL_DB', ROOT / '.local/arcade.sqlite3'))
    app.state.origin = (origin or os.getenv('APP_ORIGIN', 'http://127.0.0.1:8000')).rstrip('/')
    secure_cookie = app.state.origin.startswith('https://')
    Path(app.state.db_path).parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def db(write=False):
        conn = sqlite3.connect(app.state.db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys=ON')
        conn.execute('PRAGMA busy_timeout=10000')
        try:
            if write:
                conn.execute('BEGIN IMMEDIATE')
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    with db() as conn:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.executescript('''
            CREATE TABLE IF NOT EXISTS devices(
                id TEXT PRIMARY KEY, nickname TEXT NOT NULL, created REAL NOT NULL,
                avatar TEXT NOT NULL DEFAULT 'tiger', frame TEXT NOT NULL DEFAULT 'blue');
            CREATE TABLE IF NOT EXISTS sessions(
                hash TEXT PRIMARY KEY, device TEXT NOT NULL REFERENCES devices(id), expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS progress(
                device TEXT NOT NULL REFERENCES devices(id), day TEXT NOT NULL,
                revision INTEGER NOT NULL, state TEXT NOT NULL,
                game TEXT NOT NULL DEFAULT 'crossword', PRIMARY KEY(device,game,day));
            CREATE TABLE IF NOT EXISTS actions(
                device TEXT NOT NULL REFERENCES devices(id), day TEXT NOT NULL, request_id TEXT NOT NULL,
                payload TEXT NOT NULL, game TEXT NOT NULL DEFAULT 'crossword',
                PRIMARY KEY(device,game,day,request_id));
            CREATE TABLE IF NOT EXISTS links(
                hash TEXT PRIMARY KEY, device TEXT NOT NULL REFERENCES devices(id), expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS limits(
                key TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
                PRIMARY KEY(key,bucket));
            CREATE TABLE IF NOT EXISTS stage_records(
                bucket TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(bucket,key));
        ''')
        conn.execute('BEGIN IMMEDIATE')
        migrate(conn)

    def limit(conn, key, maximum, window):
        now = app.state.clock()
        bucket = int(now // window)
        # Persist the counter even if the later business operation rolls back.
        conn.execute('DELETE FROM limits WHERE bucket < ? AND key = ?', (bucket-1, key))
        conn.execute('INSERT INTO limits VALUES(?,?,1) ON CONFLICT(key,bucket) '
                     'DO UPDATE SET count=count+1', (key, bucket))
        count = conn.execute('SELECT count FROM limits WHERE key=? AND bucket=?',
                             (key, bucket)).fetchone()[0]
        if count > maximum:
            raise HTTPException(429, '요청이 많습니다. 잠시 후 다시 시도해 주세요.',
                                headers={'Retry-After': str(window)})

    def rate(request, category, maximum, window, device=None):
        # Only a hash is retained for short-window throttling, never a raw address.
        ip = request.client.host if request.client else 'unknown'
        with db(True) as conn:
            limit(conn, f'{category}:ip:{digest(ip)}', maximum, window)
            if device:
                limit(conn, f'{category}:device:{device}', maximum, window)

    def identify(conn, request):
        token = request.cookies.get(COOKIE, '')
        row = conn.execute('SELECT device FROM sessions WHERE hash=? AND expires>?',
                           (digest(token), app.state.clock())).fetchone()
        if not row:
            raise HTTPException(401, '기기 계정을 다시 연결해 주세요.')
        return row['device']

    def session(conn, response, device):
        token = secrets.token_urlsafe(32)
        conn.execute('INSERT INTO sessions VALUES(?,?,?)',
                     (digest(token), device, app.state.clock()+SESSION_TTL))
        response.set_cookie(COOKIE, token, max_age=SESSION_TTL, httponly=True,
                            secure=secure_cookie, samesite='strict', path='/')

    def profile(conn, device):
        identity = conn.execute('SELECT nickname,frame,gender,hair,outfit,bottom,shoes,hat,hair_color,'
                                'eyewear,neckwear,gloves,held,onboarding_complete FROM devices WHERE id=?', (device,)).fetchone()
        records = conn.execute("SELECT day,state FROM progress WHERE device=? AND game='crossword'", (device,)).fetchall()
        states = [(date.fromisoformat(row['day']), Progress.model_validate_json(row['state']))
                  for row in records]
        xp = sum(p.xp_awarded for _, p in states)
        completed = {d for d, p in states if p.completed}
        cursor = app.state.today()
        if cursor not in completed:
            cursor -= timedelta(days=1)
        streak = 0
        while cursor in completed:
            streak += 1
            cursor -= timedelta(days=1)
        rank = '낱말 달인' if xp >= 2000 else '낱말 탐험가' if xp >= 500 else '낱말 새싹'
        return Profile(device_id=device, nickname=identity['nickname'], xp=xp, streak=streak,
                       rank=rank, frame=identity['frame'], needs_onboarding=not identity['onboarding_complete'],
                       **{slot: identity[slot] for slot in ('gender', 'hair', 'outfit', 'bottom', 'shoes',
                           'hat', 'hair_color', 'eyewear', 'neckwear', 'gloves', 'held')})

    def valid_day(day):
        today = app.state.today()
        if day > today or day < today-timedelta(days=6):
            raise HTTPException(404, '최근 7일의 체험 퍼즐만 제공됩니다.')

    def load(conn, device, day):
        row = conn.execute("SELECT state FROM progress WHERE device=? AND day=? AND game='crossword'",
                           (device, day.isoformat())).fetchone()
        return Progress.model_validate_json(row['state']) if row else Progress()

    @app.middleware('http')
    async def policy(request: Request, call_next):
        if request.url.path.startswith('/api/') and request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            if request.headers.get('origin') != app.state.origin:
                return JSONResponse({'detail': '허용되지 않은 요청 출처입니다.'}, status_code=403)
            if request.headers.get('content-type', '').split(';')[0] != 'application/json':
                return JSONResponse({'detail': 'JSON 요청이 필요합니다.'}, status_code=415)
            # Bound chunked requests too, before FastAPI deserializes JSON.
            body_size = 0
            chunks = []
            async for chunk in request.stream():
                body_size += len(chunk)
                if body_size > 8192:
                    return JSONResponse({'detail': '요청이 너무 큽니다.'}, status_code=413)
                chunks.append(chunk)
            # Request.body() needs the consumed body, not a new stream.
            # Starlette replays _body to downstream Request consumers.
            request._body = b''.join(chunks)
        response = await call_next(request)
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        return response

    @app.get('/api/games/crossword/today')
    def today() -> dict[str, str]:
        return {'date': app.state.today().isoformat()}

    @app.post('/api/devices', response_model=Profile)
    def devices(request: Request, response: Response):
        with db() as conn:
            try:
                device = identify(conn, request)
                return profile(conn, device)
            except HTTPException as error:
                if error.status_code != 401:
                    raise
        rate(request, 'issue', 20, 3600)
        with db(True) as conn:
            device = str(uuid.uuid7() if hasattr(uuid, 'uuid7') else uuid.uuid4())
            conn.execute('INSERT INTO devices(id,nickname,created,onboarding_complete) VALUES(?,?,?,0)',
                         (device, f'손님{secrets.randbelow(9000)+1000}', app.state.clock()))
            session(conn, response, device)
            return profile(conn, device)

    @app.get('/api/me', response_model=Profile)
    def me(request: Request):
        with db() as conn:
            return profile(conn, identify(conn, request))

    @app.post('/api/me/onboarding', response_model=Profile)
    def onboard(body: Onboarding, request: Request):
        name = normalize(body.nickname)
        if nickname_problem(name):
            raise HTTPException(422, '닉네임은 한글·영문·숫자 2~12자로 정해 주세요.')
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'profile', 60, 60, device)
        with db(True) as conn:
            device = identify(conn, request)
            conn.execute("UPDATE devices SET nickname=?,gender=?,hair=?,outfit='basic',"
                         "bottom='navy-shorts',shoes='white-sneakers',hat='none',hair_color='natural',"
                         "eyewear='none',neckwear='none',gloves='none',held='none',onboarding_complete=1 "
                         'WHERE id=? AND onboarding_complete=0',
                         (name, body.gender, 'short' if body.gender == 'male' else 'bob', device))
            return profile(conn, device)

    @app.patch('/api/me', response_model=Profile)
    def nickname(body: ProfileUpdate, request: Request):
        name = normalize(body.nickname) if body.nickname is not None else None
        if name is not None:
            problem = nickname_problem(name)
            if problem == 'format':
                raise HTTPException(422, '닉네임은 한글·영문·숫자 2~12자로 입력해 주세요.')
            if problem:
                raise HTTPException(422, '다른 닉네임을 사용해 주세요.')
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'profile', 60, 60, device)
        with db(True) as conn:
            device = identify(conn, request)
            old = conn.execute('SELECT gender,hair FROM devices WHERE id=?', (device,)).fetchone()
            gender = body.gender or old['gender']
            hair = body.hair or old['hair']
            allowed = ('short', 'side', 'wavy') if gender == 'male' else ('bob', 'long', 'pony')
            if hair not in allowed:
                if body.hair is not None:
                    raise HTTPException(422, '선택한 아바타에 맞는 머리를 골라 주세요.')
                hair = allowed[0]
            conn.execute('UPDATE devices SET nickname=COALESCE(?,nickname), '
                         'frame=COALESCE(?,frame),'
                         'gender=?,hair=?,outfit=COALESCE(?,outfit),bottom=COALESCE(?,bottom),'
                         'shoes=COALESCE(?,shoes),hat=COALESCE(?,hat),hair_color=COALESCE(?,hair_color),'
                         'eyewear=COALESCE(?,eyewear),neckwear=COALESCE(?,neckwear),'
                         'gloves=COALESCE(?,gloves),held=COALESCE(?,held) WHERE id=?',
                         (name, body.frame, gender, hair, body.outfit, body.bottom, body.shoes,
                          body.hat, body.hair_color, body.eyewear, body.neckwear, body.gloves, body.held, device))
            return profile(conn, device)

    @app.get('/api/games/crossword/puzzles/{day}', response_model=Puzzle)
    def puzzle(day: date):
        valid_day(day)
        return public_puzzle(day)

    @app.get('/api/games/crossword/progress/{day}', response_model=Progress)
    def get_progress(day: date, request: Request):
        valid_day(day)
        with db() as conn:
            device = identify(conn, request)
            return tick(load(conn, device, day), app.state.clock())

    @app.put('/api/games/crossword/progress/{day}', response_model=Progress)
    def update_progress(day: date, body: Action, request: Request):
        valid_day(day)
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'action', 600, 60, device)
        with db(True) as conn:
            # Recheck after the transaction lock (a concurrent link may have revoked this token).
            device = identify(conn, request)
            payload = digest(body.model_dump_json())
            old = conn.execute("SELECT payload FROM actions WHERE device=? AND day=? AND request_id=? AND game='crossword'",
                               (device, day.isoformat(), body.request_id)).fetchone()
            current = load(conn, device, day)
            if old:
                if old['payload'] != payload:
                    raise HTTPException(409, '재시도 요청 내용이 달라졌습니다.')
                return tick(current, app.state.clock())
            if current.revision != body.revision:
                raise HTTPException(409, '다른 화면의 진행을 불러옵니다. 다시 시도해 주세요.')
            current = apply(current, body, day, app.state.clock())
            previous = body.revision
            current.revision += 1
            conn.execute('INSERT OR IGNORE INTO progress(device,day,revision,state) VALUES(?,?,0,?)',
                         (device, day.isoformat(), Progress().model_dump_json()))
            result = conn.execute('UPDATE progress SET state=?,revision=? '
                                  "WHERE device=? AND day=? AND revision=? AND game='crossword'",
                                  (current.model_dump_json(), current.revision,
                                   device, day.isoformat(), previous))
            if result.rowcount != 1:
                raise HTTPException(409, '진행이 변경되었습니다. 다시 불러와 주세요.')
            conn.execute('INSERT INTO actions(device,day,request_id,payload) VALUES(?,?,?,?)',
                         (device, day.isoformat(), body.request_id, payload))
            return current

    @app.post('/api/link-codes', response_model=LinkCode)
    def link(request: Request):
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'link', 5, 3600, device)
        code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(12))
        expires = app.state.clock() + 86400
        with db(True) as conn:
            device = identify(conn, request)
            conn.execute('DELETE FROM links WHERE device=? OR expires<?', (device, app.state.clock()))
            conn.execute('INSERT INTO links VALUES(?,?,?)', (digest(code), device, expires))
        return LinkCode(code=code, expires_at=expires)

    @app.post('/api/link-codes/redeem', response_model=Profile)
    def redeem(body: Redeem, request: Request, response: Response):
        with db() as conn:
            current = identify(conn, request)
        # Separate committed transaction: invalid codes consume the attempt budget too.
        rate(request, 'redeem', 10, 3600, current)
        with db(True) as conn:
            current = identify(conn, request)
            row = conn.execute('SELECT device FROM links WHERE hash=? AND expires>?',
                               (digest(body.code), app.state.clock())).fetchone()
            if not row:
                raise HTTPException(400, '코드가 올바르지 않거나 만료되었습니다.')
            target = row['device']
            conn.execute('DELETE FROM links WHERE device=?', (target,))
            # Transfer account control; do not merge/fabricate scores or delete guest records.
            conn.execute('DELETE FROM sessions WHERE device IN (?,?)', (current, target))
            session(conn, response, target)
            return profile(conn, target)

    register_board_routes(app, db, identify, rate)

    dist = ROOT / 'frontend/dist'
    if dist.exists():
        app.mount('/assets', StaticFiles(directory=dist/'assets'), name='assets')
        if (dist/'audio').is_dir():
            app.mount('/audio', StaticFiles(directory=dist/'audio'), name='audio')
        if (dist/'fonts').is_dir():
            app.mount('/fonts', StaticFiles(directory=dist/'fonts'), name='fonts')

        @app.get('/', include_in_schema=False)
        def index():
            return FileResponse(dist/'index.html', headers={'Cache-Control': 'no-cache'})

    from backend.stages import SqlStageWork, register_stage_routes
    def stage_transaction(request, callback, write=True):
        with db(write) as conn:
            return callback(SqlStageWork(conn), identify(conn, request))
    register_stage_routes(app, stage_transaction, rate)

    from backend.board_rooms import register_room_routes
    def room_limit(request, category, maximum, window):
        with db() as conn:
            device = identify(conn, request)
        rate(request, category, maximum, window, device)
    def room_profile(request):
        with db() as conn:
            return profile(conn, identify(conn, request))
    register_room_routes(app, stage_transaction, room_limit, room_profile)
    from backend.arcade_api import register_arcade_routes
    register_arcade_routes(app, stage_transaction, room_limit, room_profile)
    return app
