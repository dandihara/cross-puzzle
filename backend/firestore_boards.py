import uuid

from fastapi import HTTPException, Request

from backend.board_api import seat_names
from backend.board_models import (
    BoardAction,
    BoardCreate,
    BoardEvent,
    BoardPlayer,
    BoardState,
    GameKind,
)
from backend.board_rules import computer_turns, legal, place
from backend.firestore_store import digest


def register_board_routes(app, store, who, authenticated_rate):
    def load(work, game, match_id, device):
        row = work.get('board_matches', match_id)
        if not row or row['device'] != device or row['game'] != game:
            raise HTTPException(404, '대국을 찾을 수 없습니다.')
        return BoardState.model_validate_json(row['state'])

    def save(work, state, device):
        work.set('board_matches', state.id, {'device': device, 'game': state.game,
                                            'state': state.model_dump_json()})

    @app.get('/api/games/{game}/current', response_model=BoardState | None)
    def current(game: GameKind, request: Request, mode: str = 'ai'):
        if mode not in ('ai','local'):
            raise HTTPException(422, '지원하지 않는 대국 방식입니다.')
        def get(work):
            device, _ = who(work, request)
            pointer = work.get('board_current', digest(f'{device}:{game}:{mode}'))
            return load(work, game, pointer['match_id'], device) if pointer else None
        return store.run(get)

    @app.get('/api/games/{game}/matches/{match_id}', response_model=BoardState)
    def get_match(game: GameKind, match_id: str, request: Request):
        def get(work):
            device, _ = who(work, request)
            return load(work, game, match_id, device)
        return store.run(get)

    @app.post('/api/games/{game}/matches', response_model=BoardState)
    def create_match(game: GameKind, body: BoardCreate, request: Request):
        seat_names(body, '')  # reject bad names before spending a rate-limit slot
        authenticated_rate(request, 'board-start', 30, 3600)
        fingerprint = digest(body.model_dump_json())
        match_id, now = str(uuid.uuid4()), app.state.clock()
        def create(work):
            device, record = who(work, request)
            receipt_key = digest(f'{device}:{game}:{body.request_id}')
            receipt = work.get('board_creates', receipt_key)
            if receipt:
                if receipt['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                return load(work, game, receipt['match_id'], device)
            pointer_key = digest(f'{device}:{game}:{body.mode}')
            pointer = work.get('board_current', pointer_key)
            old = load(work, game, pointer['match_id'], device) if pointer else None
            names = seat_names(body, record['profile']['nickname'])
            players = [BoardPlayer(color=color, skin=body.black_skin if color == 1 else body.white_skin,
                name=names[color],
                computer=body.mode == 'ai' and color != body.human_color) for color in (1,2)]
            size = 15 if game == 'gomoku' else 8
            board = [0]*(size*size)
            if game == 'reversi':
                board[27],board[28],board[35],board[36] = 2,1,1,2
            state = BoardState(id=match_id, game=game, mode=body.mode, size=size, board=board,
                              human_color=body.human_color, players=players, created_at=now, updated_at=now)
            state.legal_moves = legal(game, board, 1)
            computer_turns(state)
            if old and old.status == 'playing':
                old.status, old.legal_moves = 'abandoned', []
                old.revision += 1; old.updated_at = now
                save(work, old, device)
            save(work, state, device)
            work.set('board_current', pointer_key, {'match_id': match_id})
            work.set('board_creates', receipt_key, {'match_id': match_id, 'fingerprint': fingerprint})
            return state
        return store.run(create)

    @app.post('/api/games/{game}/matches/{match_id}/actions', response_model=BoardState)
    def action(game: GameKind, match_id: str, body: BoardAction, request: Request):
        authenticated_rate(request, 'board-action', 240, 60)
        fingerprint = digest(body.model_dump_json())
        def update(work):
            device, _ = who(work, request)
            state = load(work, game, match_id, device)
            receipt_key = digest(f'{match_id}:{body.request_id}')
            receipt = work.get('board_actions', receipt_key)
            if receipt:
                if receipt['fingerprint'] != fingerprint:
                    raise HTTPException(409, '같은 요청 번호의 내용이 다릅니다.')
                return state
            if state.revision != body.revision:
                raise HTTPException(409, '다른 화면에서 진행했습니다. 최신 대국을 불러와 주세요.')
            if state.status != 'playing':
                raise HTTPException(409, '이미 끝난 대국입니다.')
            if body.player != state.turn or (state.mode == 'ai' and body.player != state.human_color):
                raise HTTPException(409, '자신의 차례를 기다려 주세요.')
            if body.action == 'resign':
                state.status, state.winner, state.reason = 'finished', 3-body.player, 'resign'
                state.legal_moves = []
                state.history.append(BoardEvent(kind='resign', player=body.player))
            else:
                if body.cell is None:
                    raise HTTPException(422, '놓을 칸을 골라 주세요.')
                place(state, body.cell, body.player)
                computer_turns(state)
            state.revision += 1; state.updated_at = app.state.clock()
            save(work, state, device)
            work.set('board_actions', receipt_key, {'fingerprint': fingerprint})
            return state
        return store.run(update)
