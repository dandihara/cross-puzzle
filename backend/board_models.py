from typing import Literal

from pydantic import Field

from backend.models import ResponseModel, StrictModel

Skin = Literal['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'sheep',
               'monkey', 'rooster', 'dog', 'pig']
GameKind = Literal['gomoku', 'reversi']


class BoardPlayer(ResponseModel):
    color: Literal[1, 2]
    name: str
    skin: Skin
    computer: bool = False


class BoardEvent(ResponseModel):
    kind: Literal['move', 'pass', 'resign']
    player: Literal[1, 2]
    cell: int | None = None
    flipped: list[int] = Field(default_factory=list)


class BoardState(ResponseModel):
    id: str
    game: GameKind
    mode: Literal['ai', 'local']
    size: int
    board: list[int]
    turn: Literal[1, 2] = 1
    human_color: Literal[1, 2] = 1
    players: list[BoardPlayer]
    status: Literal['playing', 'finished', 'abandoned'] = 'playing'
    winner: Literal[0, 1, 2] | None = None
    reason: Literal['line', 'count', 'resign', 'draw'] | None = None
    winning_cells: list[int] = Field(default_factory=list)
    legal_moves: list[int] = Field(default_factory=list)
    history: list[BoardEvent] = Field(default_factory=list)
    last_move: int | None = None
    moves: int = 0
    revision: int = 0
    created_at: float
    updated_at: float


class BoardCreate(StrictModel):
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    mode: Literal['ai', 'local'] = 'ai'
    human_color: Literal[1, 2] = 1
    black_skin: Skin = 'tiger'
    white_skin: Skin = 'rabbit'


class BoardAction(StrictModel):
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    revision: int = Field(ge=0)
    action: Literal['move', 'resign'] = 'move'
    player: Literal[1, 2]
    cell: int | None = Field(default=None, ge=0, le=224)
