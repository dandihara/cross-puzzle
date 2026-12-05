"""The same game contract with durable Firestore storage for Vercel and future apps."""
import os
import re
import secrets
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.catalog import progress_board
from backend.firestore_store import configured_store, digest, profile_from_record
from backend.game import apply, nickname_problem, normalize, public_puzzle, tick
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
from backend.web import install_policy

COOKIE, SESSION_TTL = 'natmal_session', 365*86400


def configured_origin(origin=None):
    explicit = origin or os.getenv('APP_ORIGIN', '')
    if explicit:
        return explicit.rstrip('/')
    if os.getenv('VERCEL_ENV') == 'preview':
        host = os.getenv('VERCEL_URL', '')
        if not re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app', host):
            raise RuntimeError('Preview requires APP_ORIGIN or a single valid VERCEL_URL hostname.')
        return 'https://' + host
    raise RuntimeError('APP_ORIGIN must be the exact public HTTPS origin.')


def create_app(store=None, origin=None):
    app = FastAPI(title='PLAYPOP API', version='0.1.0', docs_url=None, redoc_url=None)
    app.state.origin = configured_origin(origin)
    if not app.state.origin:
        raise RuntimeError('APP_ORIGIN must be the exact public HTTPS origin.')
    app.state.clock = time.time
    app.state.today = lambda: datetime.now(timezone(timedelta(hours=9))).date()
    store = store or configured_store()
    app.state.store = store
    install_policy(app)

    def token(request):
        return request.cookies.get(COOKIE, '')

    def who(work, request):
        return store.identify(work, token(request), app.state.clock())

    def profile(device, record):
        return profile_from_record(device, record, app.state.today())

    def identify(request):
        return store.run(lambda work: who(work, request))[0]

    def rate(request, category, maximum, window, device=None):
        store.rate(request, category, maximum, window, app.state.clock(), device)

    def authenticated_rate(request, category, maximum, window):
        store.rate(request, category, maximum, window, app.state.clock(),
                   identify=lambda work: who(work, request)[0])

    def set_cookie(response, secret):
        response.set_cookie(COOKIE, secret, max_age=SESSION_TTL, httponly=True,
                            secure=app.state.origin.startswith('https://'), samesite='strict', path='/')

    def valid_day(day):
        if day > app.state.today() or day < app.state.today()-timedelta(days=6):
            raise HTTPException(404, '최근 7일의 체험 퍼즐만 제공됩니다.')

    @app.get('/api/games/crossword/today')
    def today() -> dict[str, str]:
        return {'date': app.state.today().isoformat()}

    @app.post('/api/devices', response_model=Profile)
    def devices(request: Request, response: Response):
        try:
            return store.run(lambda work: profile(*who(work, request)))
        except HTTPException as error:
            if error.status_code != 401:
                raise
        rate(request, 'issue', 20, 3600)
        device, secret, now = str(uuid.uuid4()), secrets.token_urlsafe(32), app.state.clock()
        initial = Profile(device_id=device, nickname=f'손님{secrets.randbelow(9000)+1000}', needs_onboarding=True)
        def create(work):
            record = {'profile': initial.model_dump(), 'created': now, 'session_version': 0,
                      'completed_days': [], 'link_hash': None}
            work.set('devices', device, record)
            work.set('sessions', digest(secret), {'device': device, 'expires': now+SESSION_TTL, 'version': 0})
            return profile(device, record)
        result = store.run(create)
        set_cookie(response, secret)
        return result

    @app.get('/api/me', response_model=Profile)
    def me(request: Request):
        return store.run(lambda work: profile(*who(work, request)))

    @app.post('/api/me/onboarding', response_model=Profile)
    def onboard(body: Onboarding, request: Request):
        name = normalize(body.nickname)
        if nickname_problem(name):
            raise HTTPException(422, '닉네임은 한글·영문·숫자 2~12자로 정해 주세요.')
        rate(request, 'profile', 60, 60, identify(request))
        def update(work):
            device, record = who(work, request)
            value = Profile.model_validate(record['profile']).model_dump()
            if value['needs_onboarding']:
                value.update(nickname=name, gender=body.gender,
                             hair='short' if body.gender == 'male' else 'bob', outfit='basic',
                             bottom='navy-shorts', shoes='white-sneakers', hat='none',
                             hair_color='natural', eyewear='none', neckwear='none',
                             gloves='none', held='none', needs_onboarding=False)
                record['profile'] = value
                work.set('devices', device, record)
            return profile(device, record)
        return store.run(update)

    @app.patch('/api/me', response_model=Profile)
    def customize(body: ProfileUpdate, request: Request):
        updates = body.model_dump(exclude_none=True)
        if body.nickname is not None:
            name = normalize(body.nickname)
            if nickname_problem(name):
                raise HTTPException(422, '다른 닉네임을 사용해 주세요.')
            updates['nickname'] = name
        rate(request, 'profile', 60, 60, identify(request))
        def update(work):
            device, record = who(work, request)
            value = Profile.model_validate(record['profile']).model_dump()
            value.update(updates)
            allowed = ('short','side','wavy') if value['gender'] == 'male' else ('bob','long','pony')
            if value['hair'] not in allowed:
                if body.hair is not None:
                    raise HTTPException(422, '선택한 아바타에 맞는 머리를 골라 주세요.')
                value['hair'] = allowed[0]
            record['profile'] = Profile.model_validate(value).model_dump()
            work.set('devices', device, record)
            return profile(device, record)
        return store.run(update)

    @app.get('/api/games/crossword/puzzles/{day}', response_model=Puzzle)
    def puzzle(day: date, request: Request):
        valid_day(day)
        def load(work):
            saved = None
            if token(request):
                try:
                    device, _ = who(work, request)
                    saved = work.get('progress', f'{device}:{day.isoformat()}')
                except HTTPException as error:
                    if error.status_code != 401:
                        raise
            return progress_board(work, day, saved)
        words, sample = store.run(load)
        return public_puzzle(day, words, sample)

    @app.get('/api/games/crossword/progress/{day}', response_model=Progress)
    def get_progress(day: date, request: Request):
        valid_day(day)
        def load(work):
            device, _ = who(work, request)
            row = work.get('progress', f'{device}:{day.isoformat()}')
            return tick(Progress.model_validate_json(row['state']) if row else Progress(), app.state.clock())
        return store.run(load)

    @app.put('/api/games/crossword/progress/{day}', response_model=Progress)
    def update_progress(day: date, body: Action, request: Request):
        valid_day(day)
        rate(request, 'action', 600, 60, identify(request))
        fingerprint = digest(body.model_dump_json())
        def update(work):
            device, record = who(work, request)
            key = f'{device}:{day.isoformat()}'
            action_key = digest(f'{key}:{body.request_id}')
            replay = work.get('actions', action_key)
            saved = work.get('progress', key)
            current = Progress.model_validate_json(saved['state']) if saved else Progress()
            if replay:
                if replay['payload'] != fingerprint:
                    raise HTTPException(409, '재시도 요청 내용이 달라졌습니다.')
                return tick(current, app.state.clock())
            if current.revision != body.revision:
                raise HTTPException(409, '다른 화면의 진행을 불러옵니다. 다시 시도해 주세요.')
            previous_xp = current.xp_awarded
            words, sample = progress_board(work, day, saved)
            current = apply(current, body, day, app.state.clock(), words)
            current.revision += 1
            work.set('progress', key, {'device': device, 'day': day.isoformat(), 'state': current.model_dump_json(),
                                      'puzzle_snapshot': words, 'puzzle_sample': sample})
            work.set('actions', action_key, {'payload': fingerprint})
            if current.xp_awarded > previous_xp:
                record['profile']['xp'] += current.xp_awarded-previous_xp
                record['completed_days'] = sorted(set(record.get('completed_days', [])) | {day.isoformat()})
                work.set('devices', device, record)
            return current
        return store.run(update)

    @app.post('/api/link-codes', response_model=LinkCode)
    def issue_link(request: Request):
        rate(request, 'link', 5, 3600, identify(request))
        code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(12))
        expires = app.state.clock()+86400
        def issue(work):
            device, record = who(work, request)
            if record.get('link_hash'):
                work.delete('links', record['link_hash'])
            record['link_hash'] = digest(code)
            work.set('links', digest(code), {'device': device, 'expires': expires})
            work.set('devices', device, record)
            return LinkCode(code=code, expires_at=expires)
        return store.run(issue)

    @app.post('/api/link-codes/redeem', response_model=Profile)
    def redeem_link(body: Redeem, request: Request, response: Response):
        rate(request, 'redeem', 10, 3600, identify(request))
        secret = secrets.token_urlsafe(32)
        def redeem(work):
            current, current_record = who(work, request)
            link = work.get('links', digest(body.code))
            if not link or link['expires'] <= app.state.clock():
                raise HTTPException(400, '코드가 올바르지 않거나 만료되었습니다.')
            target = link['device']
            target_record = current_record if target == current else work.get('devices', target)
            if not target_record or target_record.get('link_hash') != digest(body.code):
                raise HTTPException(400, '코드가 올바르지 않거나 만료되었습니다.')
            current_record['session_version'] += 1
            work.set('devices', current, current_record)
            if target != current:
                target_record['session_version'] += 1
            target_record['link_hash'] = None
            work.set('devices', target, target_record)
            work.delete('links', digest(body.code))
            work.set('sessions', digest(secret), {'device': target, 'expires': app.state.clock()+SESSION_TTL,
                                                'version': target_record['session_version']})
            return profile(target, target_record)
        result = store.run(redeem)
        set_cookie(response, secret)
        return result

    from backend.firestore_boards import register_board_routes
    register_board_routes(app, store, who, authenticated_rate)
    from backend.stages import register_stage_routes
    def stage_transaction(request, callback, write=True):
        return store.run(lambda work: callback(work, who(work, request)[0]))
    register_stage_routes(app, stage_transaction, rate, authenticated_rate=authenticated_rate)
    from backend.board_rooms import register_room_routes
    register_room_routes(app, stage_transaction, authenticated_rate,
                         lambda request: store.run(lambda work: profile(*who(work, request))))
    from backend.arcade_api import register_arcade_routes
    register_arcade_routes(app, stage_transaction, authenticated_rate,
                           lambda request: store.run(lambda work: profile(*who(work, request))))
    dist = Path(__file__).resolve().parents[1]/'frontend/dist'
    if dist.exists():
        for folder in ('assets','audio','fonts'):
            if (dist/folder).is_dir():
                app.mount('/'+folder, StaticFiles(directory=dist/folder), name=folder)
        @app.get('/', include_in_schema=False)
        def index():
            return FileResponse(dist/'index.html', headers={'Cache-Control': 'no-cache'})
    return app
