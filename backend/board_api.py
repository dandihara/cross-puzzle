import hashlib
import uuid

from fastapi import HTTPException, Request

from backend.board_models import BoardAction, BoardCreate, BoardPlayer, BoardState, GameKind
from backend.board_rules import computer_turns, legal, place
from backend.game import nickname_problem, normalize


def seat_names(body: BoardCreate, nickname: str) -> dict[int, str]:
    """Display names per color. Shared by the SQLite and Firestore board routes.

    ai: the human seat gets the account nickname, the other '컴퓨터'; custom names are rejected.
    local: defaults are nickname for human_color and '친구' for the other, then black_name /
    white_name (nickname rules) override per color. Names are snapshots for this match only.
    """
    if body.mode == 'ai':
        if body.black_name is not None or body.white_name is not None:
            raise HTTPException(422, '컴퓨터 대국에서는 이름을 정할 수 없습니다.')
        return {color: nickname if color == body.human_color else '컴퓨터' for color in (1, 2)}
    names = {color: nickname if color == body.human_color else '친구' for color in (1, 2)}
    for color, raw in ((1, body.black_name), (2, body.white_name)):
        if raw is None:
            continue
        name = normalize(raw)
        problem = nickname_problem(name)
        if problem == 'format':
            raise HTTPException(422, '이름은 한글·영문·숫자 2~12자로 입력해 주세요.')
        if problem:
            raise HTTPException(422, '다른 이름을 사용해 주세요.')
        names[color] = name
    return names


def register_board_routes(app, db, identify, rate):
    with db(True) as conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS board_matches(
            id TEXT PRIMARY KEY,device TEXT NOT NULL REFERENCES devices(id),game TEXT NOT NULL,
            mode TEXT NOT NULL,status TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL,
            request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,created REAL NOT NULL,updated REAL NOT NULL,
            UNIQUE(device,game,request_id))''')
        conn.execute('''CREATE TABLE IF NOT EXISTS board_actions(
            match_id TEXT NOT NULL REFERENCES board_matches(id),request_id TEXT NOT NULL,
            fingerprint TEXT NOT NULL,PRIMARY KEY(match_id,request_id))''')
        conn.execute('CREATE INDEX IF NOT EXISTS board_owner ON board_matches(device,game,mode,updated)')

    def load(conn, game, match_id, device):
        row = conn.execute('SELECT state FROM board_matches WHERE id=? AND game=? AND device=?',
                           (match_id, game, device)).fetchone()
        if not row:
            raise HTTPException(404, '대국을 찾을 수 없습니다.')
        return BoardState.model_validate_json(row['state'])

    def save(conn, state, device, previous):
        state.revision += 1
        state.updated_at = app.state.clock()
        result = conn.execute('UPDATE board_matches SET state=?,status=?,revision=?,updated=? '
                              'WHERE id=? AND device=? AND revision=?',
                              (state.model_dump_json(), state.status, state.revision,
                               state.updated_at, state.id, device, previous))
        if result.rowcount != 1:
            raise HTTPException(409, '다른 화면에서 진행했습니다. 다시 불러와 주세요.')

    @app.get('/api/games/{game}/current', response_model=BoardState | None)
    def current_match(game: GameKind, request: Request, mode: str = 'ai'):
        if mode not in ('ai', 'local'):
            raise HTTPException(422, '지원하지 않는 대국 방식입니다.')
        with db() as conn:
            device = identify(conn, request)
            row = conn.execute('SELECT state FROM board_matches WHERE device=? AND game=? '
                               'AND mode=? ORDER BY updated DESC,rowid DESC LIMIT 1',
                               (device, game, mode)).fetchone()
            return BoardState.model_validate_json(row['state']) if row else None

    @app.get('/api/games/{game}/matches/{match_id}', response_model=BoardState)
    def get_match(game: GameKind, match_id: str, request: Request):
        with db() as conn:
            return load(conn, game, match_id, identify(conn, request))

    @app.post('/api/games/{game}/matches', response_model=BoardState)
    def create_match(game: GameKind, body: BoardCreate, request: Request):
        seat_names(body, '')  # reject bad names before spending a rate-limit slot
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'board-start', 30, 3600, device)
        fingerprint = hashlib.sha256(body.model_dump_json().encode()).hexdigest()
        with db(True) as conn:
            device = identify(conn, request)
            replay = conn.execute('SELECT state,fingerprint FROM board_matches '
                                  'WHERE device=? AND game=? AND request_id=?',
                                  (device, game, body.request_id)).fetchone()
            if replay:
                if replay['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                return BoardState.model_validate_json(replay['state'])
            nickname = conn.execute('SELECT nickname FROM devices WHERE id=?', (device,)).fetchone()[0]
            names = seat_names(body, nickname)
            players = [BoardPlayer(color=color, name=names[color],
                skin=body.black_skin if color == 1 else body.white_skin,
                computer=body.mode == 'ai' and color != body.human_color) for color in (1, 2)]
            size = 15 if game == 'gomoku' else 8
            board = [0] * (size*size)
            if game == 'reversi':
                board[27], board[28], board[35], board[36] = 2, 1, 1, 2
            now = app.state.clock()
            state = BoardState(id=str(uuid.uuid7() if hasattr(uuid, 'uuid7') else uuid.uuid4()),
                game=game, mode=body.mode, size=size, board=board,
                human_color=body.human_color, players=players, created_at=now, updated_at=now)
            state.legal_moves = legal(game, state.board, state.turn)
            computer_turns(state)
            # A restart preserves the prior row as abandoned, rather than overwriting records.
            active = conn.execute("SELECT id FROM board_matches WHERE device=? AND game=? "
                                  "AND mode=? AND status='playing'", (device, game, body.mode)).fetchall()
            for row in active:
                old = load(conn, game, row['id'], device)
                old.status, old.legal_moves = 'abandoned', []
                save(conn, old, device, old.revision)
            conn.execute('INSERT INTO board_matches VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                (state.id, device, game, body.mode, state.status, state.revision,
                 state.model_dump_json(), body.request_id, fingerprint, now, now))
            return state

    @app.post('/api/games/{game}/matches/{match_id}/actions', response_model=BoardState)
    def move(game: GameKind, match_id: str, body: BoardAction, request: Request):
        with db() as conn:
            device = identify(conn, request)
        rate(request, 'board-action', 240, 60, device)
        fingerprint = hashlib.sha256(body.model_dump_json().encode()).hexdigest()
        with db(True) as conn:
            device = identify(conn, request)
            state = load(conn, game, match_id, device)
            replay = conn.execute('SELECT fingerprint FROM board_actions WHERE match_id=? AND request_id=?',
                                  (match_id, body.request_id)).fetchone()
            if replay:
                if replay['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                return state
            if state.revision != body.revision:
                raise HTTPException(409, '다른 화면에서 진행했습니다. 최신 대국을 불러와 주세요.')
            if state.status != 'playing':
                raise HTTPException(409, '이미 끝난 대국입니다.')
            if body.player != state.turn or (state.mode == 'ai' and body.player != state.human_color):
                raise HTTPException(409, '자신의 차례를 기다려 주세요.')
            if body.action == 'resign':
                from backend.board_models import BoardEvent
                state.status, state.winner, state.reason = 'finished', 3-body.player, 'resign'
                state.legal_moves = []
                state.history.append(BoardEvent(kind='resign', player=body.player))
            else:
                if body.cell is None:
                    raise HTTPException(422, '놓을 칸을 골라 주세요.')
                place(state, body.cell, body.player)
                computer_turns(state)
            save(conn, state, device, body.revision)
            conn.execute('INSERT INTO board_actions VALUES(?,?,?)', (match_id, body.request_id, fingerprint))
            return state
