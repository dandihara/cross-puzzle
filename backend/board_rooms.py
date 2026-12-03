"""Invite-code online rooms for Gomoku and Othello.

Storage-agnostic: every endpoint runs inside transaction(request, callback(work, device)),
the same atomic unit used by crossword stages (SQLite BEGIN IMMEDIATE or a Firestore
transaction). The room document is the single source of truth; nothing is kept in
per-connection memory except a best-effort poll throttle.

Policy (documented in docs/board-online.md):
- waiting room closes after WAIT_TTL without activity; host leaving closes it
- the player on turn has TURN_IDLE seconds (server clock). After that the opponent may claim a
  timeout win; if nobody claims, any read or write of the room after TURN_IDLE + TURN_GRACE
  settles the same timeout loss lazily inside the same transaction
- if the player on turn is observed disconnected during the turn (no presence for
  PRESENCE_ONLINE_PLAYING seconds) the turn is marked turn_disconnected and the limit becomes
  TURN_IDLE_DISCONNECTED for the rest of that turn, even after reconnecting
- the 1-minute result needs proof the player on turn was connected at the deadline (seen at or
  after turn_started + TURN_IDLE); otherwise the server waits until presence either confirms it
  or the 25 s window marks the turn disconnected. See turn_rules().
- leaving during play is a resignation; rematch needs both players and swaps colors
"""
import hashlib
import secrets
import threading
import uuid
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from backend.board_models import (
    BoardEvent,
    BoardPlayer,
    BoardState,
    GameKind,
    RoomAction,
    RoomCreate,
    RoomEmpty,
    RoomJoin,
    RoomLook,
    RoomPoll,
    RoomReady,
    RoomSeat,
    RoomView,
)
from backend.board_rules import legal, place

CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # no 0/O/1/I confusion
WAIT_TTL = 30 * 60          # waiting room without activity
FINISHED_TTL = 30 * 60      # result screen / rematch window
TURN_IDLE = 60              # seconds the player on turn has; opponent may claim from then on
TURN_IDLE_DISCONNECTED = 300  # limit for a turn during which the player on turn was disconnected
TURN_GRACE = 5              # after the limit + TURN_GRACE the server settles the timeout itself
PRESENCE_WRITE = 20         # throttle presence writes from polling (waiting / result screen)
PRESENCE_ONLINE = 45        # seen within this window counts as connected (waiting / result screen)
PRESENCE_WRITE_PLAYING = 10   # during a match: presence is written at most every 10 s
PRESENCE_ONLINE_PLAYING = 25  # during a match: seen within 25 s counts as connected
POLL_LIMIT = (90, 60)       # per device per instance, in-memory only

ROOMS, CODES, MEMBERS, RECEIPTS, ARCHIVE = (
    'board_rooms', 'board_room_codes', 'board_room_members', 'board_room_actions', 'board_room_matches')


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def member_key(device: str, game: str) -> str:
    return digest(f'room-member:{device}:{game}')


class PollThrottle:
    """Cheap per-instance guard so polling does not need a database write to be limited."""
    def __init__(self, maximum, window):
        self.maximum, self.window = maximum, window
        self.hits = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key, now):
        with self.lock:
            hits = self.hits[key]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.maximum:
                raise HTTPException(429, '요청이 많습니다. 잠시 후 다시 시도해 주세요.',
                                    headers={'Retry-After': str(max(1, int(hits[0] + self.window - now) + 1))})
            hits.append(now)
            if len(self.hits) > 5000:  # bound memory on long-lived instances
                for stale in [k for k, v in self.hits.items() if not v or v[-1] <= now - self.window]:
                    del self.hits[stale]


def new_seat(device, profile, skin, now):
    look = RoomLook.model_validate(profile.model_dump()).model_dump()
    return {'device': device, 'nickname': profile.nickname, 'look': look, 'skin': skin,
            'ready': False, 'seen': now, 'left': False, 'rematch': False}


def seat_index(room, device):
    for index, seat in enumerate(room['seats']):
        if seat and seat['device'] == device:
            return index
    return None


def colors(room):
    """Seat 0 is black in odd-numbered games, then colors alternate on every rematch."""
    first = 1 if room['games'] % 2 == 1 else 2
    return [first, 3 - first]


def bump(room, now, activity=True):
    room['revision'] += 1
    if activity:
        room['activity'] = now


def close(work, room, reason, now):
    room['status'], room['closed_reason'] = 'closed', reason
    work.delete(CODES, room['code'])
    bump(room, now)


def presence_windows(room):
    """(write interval, online window) for the room's current phase."""
    if room['status'] == 'playing':
        return PRESENCE_WRITE_PLAYING, PRESENCE_ONLINE_PLAYING
    return PRESENCE_WRITE, PRESENCE_ONLINE


def on_turn_seat(room):
    turn = room['match']['turn']
    return room['seats'][colors(room).index(turn)]


def turn_rules(room):
    """(deadline, disconnected, confirmed) for the current turn of a playing room.

    confirmed: the player on turn was seen at or after the 1-minute deadline, i.e. connected when
    it passed. Only then can the 1-minute result happen. A seat that was never confirmed is either
    still being checked (seen within 25 s) or is marked disconnected and gets 5 minutes.
    """
    disconnected = bool(room.get('turn_disconnected'))
    seen = on_turn_seat(room)['seen']
    confirmed = not disconnected and seen >= room['turn_started'] + TURN_IDLE
    limit = TURN_IDLE_DISCONNECTED if disconnected else TURN_IDLE
    return room['turn_started'] + limit, disconnected, confirmed


def observe_turn(room, now):
    """Lazily record that the player on turn was disconnected during this turn.

    Runs before the caller refreshes its own presence, so a player returning after a gap is
    still recorded as disconnected (the 5-minute limit stays for this turn). Once a seat was
    confirmed connected at the 1-minute deadline, a later disconnect no longer extends the turn.
    """
    _, disconnected, confirmed = turn_rules(room)
    if disconnected or confirmed:
        return False
    if now - on_turn_seat(room)['seen'] > PRESENCE_ONLINE_PLAYING:
        room['turn_disconnected'] = True
        bump(room, now, activity=False)
        return True
    return False


def expire(work, room, now):
    """Lazy server-clock expiry, disconnect observation and timeout; True when the room changed."""
    idle = now - room['activity']
    if (room['status'] == 'waiting' and idle > WAIT_TTL) or (room['status'] == 'finished' and idle > FINISHED_TTL):
        close(work, room, 'expired', now)
        return True
    if room['status'] != 'playing':
        return False
    changed = observe_turn(room, now)
    deadline, disconnected, confirmed = turn_rules(room)
    if (confirmed or disconnected) and now > deadline + TURN_GRACE:
        # Nobody claimed: the player on turn loses on time. Derived only from stored turn_started,
        # presence and the disconnect mark, so a rolled-back judgement re-derives the same result.
        # (This replaces the old 24h 'inactive' abandonment, which can no longer be reached.)
        state = BoardState.model_validate(room['match'])
        finish_timeout(room, state, 3 - state.turn, now)
        changed = True
    return changed


def finish_timeout(room, state, winner, now):
    state.status, state.winner, state.reason, state.legal_moves = 'finished', winner, 'timeout', []
    state.revision += 1
    state.updated_at = now
    room['match'] = state.model_dump(mode='json')
    room['status'] = 'finished'
    bump(room, now)  # result screen / rematch window starts when the result is settled


def start_match(room, now):
    room['games'] += 1
    seat_colors = colors(room)
    by_color = {seat_colors[i]: room['seats'][i] for i in (0, 1)}
    players = [BoardPlayer(color=c, name=by_color[c]['nickname'], skin=by_color[c]['skin']) for c in (1, 2)]
    size = 15 if room['game'] == 'gomoku' else 8
    board = [0] * (size * size)
    if room['game'] == 'reversi':
        board[27], board[28], board[35], board[36] = 2, 1, 1, 2
    # Revisions keep increasing across rematches in one room, so a delayed or re-sent action
    # built against the previous match (no match id in RoomAction) can never match the new one.
    revision = room['match']['revision'] + 1 if room['match'] else 0
    state = BoardState(id=str(uuid.uuid4()), game=room['game'], mode='online', size=size, board=board,
                       players=players, created_at=now, updated_at=now, revision=revision)
    state.legal_moves = legal(state.game, board, 1)
    room['match'] = state.model_dump(mode='json')
    room['status'], room['turn_started'], room['turn_disconnected'] = 'playing', now, False
    for seat in room['seats']:
        seat['ready'] = seat['rematch'] = False


def view(room, device, now) -> RoomView:
    you = seat_index(room, device)
    seat_colors = colors(room) if room['match'] else [None, None]
    online_window = presence_windows(room)[1]
    seats = [None if seat is None else RoomSeat(
        nickname=seat['nickname'], look=RoomLook.model_validate(seat['look']), skin=seat['skin'],
        ready=seat['ready'], left=seat['left'], rematch=seat['rematch'], color=seat_colors[i],
        online=not seat['left'] and now - seat['seen'] <= online_window) for i, seat in enumerate(room['seats'])]
    status = room['status']
    deadline, grace = turn_rules(room)[:2] if status == 'playing' else (None, False)
    return RoomView(id=room['id'], game=room['game'], code=room['code'], status=status,
                    closed_reason=room.get('closed_reason'), you=you, seats=seats,
                    match=BoardState.model_validate(room['match']) if room['match'] else None,
                    revision=room['revision'], server_time=now,
                    expires_at=room['activity'] + (WAIT_TTL if status == 'waiting' else FINISHED_TTL)
                    if status in ('waiting', 'finished') else None,
                    turn_deadline=deadline, turn_grace=grace)


def register_room_routes(app, transaction, limit, load_profile):
    """transaction(request, cb(work, device), write) and limit(request, category, max, window)."""
    base = '/api/games/{game}/rooms'
    throttle = PollThrottle(*POLL_LIMIT)

    def clock():
        return app.state.clock()

    def member_room(work, game, room_id, device):
        room = work.get(ROOMS, room_id)
        if not room or room['game'] != game or seat_index(room, device) is None:
            raise HTTPException(404, '방을 찾을 수 없어요.')
        return room

    def vacate(work, game, device, now, keep=None):
        """Leave whatever room this account is in (except `keep`). Never ends a live match silently."""
        pointer = work.get(MEMBERS, member_key(device, game))
        if not pointer or pointer['room'] == keep:
            return
        room = work.get(ROOMS, pointer['room'])
        if room:
            expire(work, room, now)
            index = seat_index(room, device)
            if room['status'] == 'playing':
                raise HTTPException(409, '진행 중인 온라인 대국이 있어요. 먼저 끝내 주세요.')
            if index is not None:
                leave_seat(work, room, index, now)
            work.set(ROOMS, room['id'], room)
        work.delete(MEMBERS, member_key(device, game))

    def leave_seat(work, room, index, now):
        seat = room['seats'][index]
        if room['status'] == 'waiting':
            if index == 0:
                close(work, room, 'host_left', now)
            else:
                room['seats'][1] = None
                room['seats'][0]['ready'] = False
                bump(room, now)
        elif room['status'] == 'playing':
            state = BoardState.model_validate(room['match'])
            color = colors(room)[index]
            state.status, state.winner, state.reason, state.legal_moves = 'finished', 3 - color, 'resign', []
            state.history.append(BoardEvent(kind='resign', player=color))
            state.revision += 1
            state.updated_at = now
            room['match'] = state.model_dump(mode='json')
            room['status'] = 'finished'
            seat['left'] = True
            work.delete(CODES, room['code'])
            bump(room, now)
        elif room['status'] == 'finished':
            seat['left'], seat['rematch'] = True, False
            if all(s is None or s['left'] for s in room['seats']):
                close(work, room, 'left', now)
            else:
                bump(room, now)

    @app.get(base + '/current', response_model=RoomView | None)
    def current(game: GameKind, request: Request):
        def load(work, device):
            now = clock()
            pointer = work.get(MEMBERS, member_key(device, game))
            room = work.get(ROOMS, pointer['room']) if pointer else None
            if room is None or seat_index(room, device) is None:
                if pointer:
                    work.delete(MEMBERS, member_key(device, game))
                return None
            if expire(work, room, now):
                work.set(ROOMS, room['id'], room)
            if room['status'] == 'closed' or room['seats'][seat_index(room, device)]['left']:
                work.delete(MEMBERS, member_key(device, game))
                return None
            return view(room, device, now)
        return transaction(request, load)

    @app.post(base, response_model=RoomView)
    def create(game: GameKind, body: RoomCreate, request: Request):
        limit(request, 'room-create', 20, 3600)
        profile = load_profile(request)
        fingerprint = digest(body.model_dump_json())

        def make(work, device):
            now = clock()
            receipt_key = digest(f'room-create:{device}:{game}:{body.request_id}')
            receipt = work.get(RECEIPTS, receipt_key)
            if receipt:
                if receipt['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                room = work.get(ROOMS, receipt['room'])
                return view(room, device, now)
            for _ in range(8):
                code = ''.join(secrets.choice(CODE_ALPHABET) for _ in range(6))
                taken = work.get(CODES, code)
                if not taken:
                    break
                other = work.get(ROOMS, taken['room'])
                if other is None or other['status'] == 'closed' or expire(work, other, now):
                    if other:
                        work.set(ROOMS, other['id'], other)
                    break
            else:
                raise HTTPException(503, '방 코드를 만들지 못했어요. 다시 시도해 주세요.')
            vacate(work, game, device, now)
            room = {'id': str(uuid.uuid4()), 'game': game, 'code': code, 'status': 'waiting',
                    'closed_reason': None, 'seats': [new_seat(device, profile, body.skin, now), None],
                    'created': now, 'activity': now, 'revision': 1, 'games': 0, 'match': None,
                    'turn_started': now}
            work.set(ROOMS, room['id'], room)
            work.set(CODES, code, {'room': room['id']})
            work.set(MEMBERS, member_key(device, game), {'room': room['id']})
            work.set(RECEIPTS, receipt_key, {'fingerprint': fingerprint, 'room': room['id']})
            return view(room, device, now)
        return transaction(request, make)

    @app.post(base + '/join', response_model=RoomView)
    def join(game: GameKind, body: RoomJoin, request: Request):
        # Counted before lookup so wrong guesses consume the same budget as real joins.
        limit(request, 'room-join', 20, 600)
        profile = load_profile(request)
        code = body.code.upper()

        def enter(work, device):
            now = clock()
            mapping = work.get(CODES, code) if all(ch in CODE_ALPHABET for ch in code) else None
            room = work.get(ROOMS, mapping['room']) if mapping else None
            if room is None or room['game'] != game:
                raise HTTPException(404, '방 코드를 찾을 수 없어요.')
            if expire(work, room, now):
                work.set(ROOMS, room['id'], room)
            index = seat_index(room, device)
            if index is not None and not room['seats'][index]['left'] and room['status'] != 'closed':
                return view(room, device, now)  # retry or second tab: same seat, never a second player
            if room['status'] == 'closed':
                raise HTTPException(410, '만료되었거나 닫힌 방이에요.')
            if room['status'] != 'waiting' or room['seats'][1] is not None:
                raise HTTPException(409, '방이 가득 찼어요.')
            vacate(work, game, device, now, keep=room['id'])
            room['seats'][1] = new_seat(device, profile, body.skin, now)
            room['seats'][0]['ready'] = False
            bump(room, now)
            work.set(ROOMS, room['id'], room)
            work.set(MEMBERS, member_key(device, game), {'room': room['id']})
            return view(room, device, now)
        return transaction(request, enter)

    @app.get(base + '/{room_id}', response_model=RoomPoll)
    def poll(game: GameKind, room_id: str, request: Request, since: int = -1):
        def read(work, device):
            now = clock()
            throttle.check(device, now)
            room = member_room(work, game, room_id, device)
            index = seat_index(room, device)
            dirty = expire(work, room, now)
            seat = room['seats'][index]
            write_every, online_window = presence_windows(room)
            # The player on turn is always written once after the 1-minute deadline passes: that
            # single write is the proof of being connected when it expired (see turn_rules).
            proof = room['status'] == 'playing' and on_turn_seat(room) is seat and \
                seat['seen'] < room['turn_started'] + TURN_IDLE <= now
            if room['status'] != 'closed' and not seat['left'] and (now - seat['seen'] >= write_every or proof):
                seat['seen'], dirty = now, True  # presence only; revision is unchanged
            if dirty:
                work.set(ROOMS, room_id, room)
            other = room['seats'][1 - index]
            opponent = bool(other and not other['left'] and now - other['seen'] <= online_window)
            if room['revision'] == since:
                return RoomPoll(changed=False, revision=room['revision'], server_time=now, opponent_online=opponent)
            return RoomPoll(changed=True, revision=room['revision'], server_time=now,
                            opponent_online=opponent, room=view(room, device, now))
        return transaction(request, read)

    def mutate(request, game, room_id, change):
        def run(work, device):
            now = clock()
            room = member_room(work, game, room_id, device)
            index = seat_index(room, device)
            if expire(work, room, now):
                work.set(ROOMS, room_id, room)
            if room['status'] == 'closed':
                # Nothing can change a closed room; drop this account's pointer so a new room is free.
                work.delete(MEMBERS, member_key(device, game))
                return view(room, device, now)
            room['seats'][index]['seen'] = now
            result = change(work, room, index, device, now)
            work.set(ROOMS, room_id, room)
            return result or view(room, device, now)
        return transaction(request, run)

    @app.post(base + '/{room_id}/ready', response_model=RoomView)
    def ready(game: GameKind, room_id: str, body: RoomReady, request: Request):
        limit(request, 'room-state', 120, 60)

        def change(work, room, index, device, now):
            if room['status'] != 'waiting':
                raise HTTPException(409, '대기 중인 방이 아니에요.')
            if room['seats'][1] is None:
                raise HTTPException(409, '상대가 들어오면 준비할 수 있어요.')
            if room['seats'][index]['ready'] != body.ready:
                room['seats'][index]['ready'] = body.ready
                if all(seat['ready'] for seat in room['seats']):
                    start_match(room, now)
                bump(room, now)
        return mutate(request, game, room_id, change)

    @app.post(base + '/{room_id}/actions', response_model=RoomView)
    def act(game: GameKind, room_id: str, body: RoomAction, request: Request):
        limit(request, 'room-action', 240, 60)
        fingerprint = digest(body.model_dump_json())

        def change(work, room, index, device, now):
            receipt_key = digest(f'{room_id}:{device}:{body.request_id}')
            receipt = work.get(RECEIPTS, receipt_key)
            if receipt:
                if receipt['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                return view(room, device, now)  # duplicate delivery: no second move
            color = colors(room)[index] if room['match'] else None
            settled = room['match'] and room['match']['reason'] == 'timeout' and room['match']['winner'] == color
            if body.action == 'claim' and room['status'] == 'finished' and settled:
                # The server already settled this timeout (lazily, or via an earlier claim from the
                # other tab): the claim's goal is met, so answer 200 with the one shared result.
                work.set(RECEIPTS, receipt_key, {'fingerprint': fingerprint})
                return view(room, device, now)
            if room['status'] != 'playing':
                raise HTTPException(409, '진행 중인 대국이 아니에요.')
            state = BoardState.model_validate(room['match'])
            if state.revision != body.revision:
                raise HTTPException(409, '판이 바뀌었어요. 최신 상태를 불러옵니다.')
            if body.action == 'move':
                if state.turn != color:
                    raise HTTPException(409, '상대 차례예요.')
                if body.cell is None:
                    raise HTTPException(422, '놓을 칸을 골라 주세요.')
                place(state, body.cell, color)
                room['turn_started'], room['turn_disconnected'] = now, False  # every move starts a new turn
            elif body.action == 'resign':
                state.status, state.winner, state.reason, state.legal_moves = 'finished', 3 - color, 'resign', []
                state.history.append(BoardEvent(kind='resign', player=color))
            else:  # claim: the opponent has been idle past TURN_IDLE by the server clock
                if state.turn == color:
                    raise HTTPException(409, '내 차례에는 요청할 수 없어요.')
                deadline, disconnected, confirmed = turn_rules(room)
                if now < deadline:
                    raise HTTPException(409, '아직 상대의 제한 시간이 남았어요.')
                if not (disconnected or confirmed):
                    # Passed 60 s but not yet known whether the opponent was connected at the
                    # deadline: their next poll confirms it, or 25 s of silence grants 5 minutes.
                    raise HTTPException(409, '상대 연결을 확인하고 있어요. 잠시 후 결과가 나와요.')
                finish_timeout(room, state, color, now)
                work.set(RECEIPTS, receipt_key, {'fingerprint': fingerprint})
                return None
            state.revision += 1
            state.updated_at = now
            room['match'] = state.model_dump(mode='json')
            if state.status == 'finished':
                room['status'] = 'finished'
            bump(room, now)
            work.set(RECEIPTS, receipt_key, {'fingerprint': fingerprint})
        return mutate(request, game, room_id, change)

    @app.post(base + '/{room_id}/rematch', response_model=RoomView)
    def rematch(game: GameKind, room_id: str, body: RoomEmpty, request: Request):
        limit(request, 'room-state', 120, 60)

        def change(work, room, index, device, now):
            if room['status'] != 'finished':
                raise HTTPException(409, '대국이 끝난 뒤에 재대결할 수 있어요.')
            if any(seat['left'] for seat in room['seats']):
                raise HTTPException(409, '상대가 방을 나갔어요.')
            if room['seats'][index]['rematch']:
                return
            room['seats'][index]['rematch'] = True
            if all(seat['rematch'] for seat in room['seats']):
                old = room['match']
                work.set(ARCHIVE, old['id'], {'room': room['id'], 'game': game, 'state': old,
                                             'devices': [seat['device'] for seat in room['seats']]})
                start_match(room, now)
            bump(room, now)
        return mutate(request, game, room_id, change)

    @app.post(base + '/{room_id}/leave', response_model=RoomView)
    def leave(game: GameKind, room_id: str, body: RoomEmpty, request: Request):
        limit(request, 'room-state', 120, 60)

        def change(work, room, index, device, now):
            work.delete(MEMBERS, member_key(device, game))
            if room['status'] != 'closed' and not room['seats'][index]['left']:
                result = view(room, device, now)  # computed before a guest seat is cleared
                leave_seat(work, room, index, now)
                if room['seats'][index] is None:
                    return result.model_copy(update={'status': 'closed', 'closed_reason': 'left'})
        return mutate(request, game, room_id, change)

    return {'clock': clock}
