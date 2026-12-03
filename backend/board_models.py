from typing import Literal

from pydantic import Field

from backend.cosmetics import (
    BottomId,
    EyewearId,
    GlovesId,
    HairColor,
    HatId,
    HeldId,
    NeckwearId,
    OutfitId,
    ShoesId,
)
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
    mode: Literal['ai', 'local', 'online']
    size: int
    board: list[int]
    turn: Literal[1, 2] = 1
    human_color: Literal[1, 2] = 1
    players: list[BoardPlayer]
    status: Literal['playing', 'finished', 'abandoned'] = 'playing'
    winner: Literal[0, 1, 2] | None = None
    reason: Literal['line', 'count', 'resign', 'draw', 'timeout'] | None = None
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
    # Same-device (mode='local') display names. Validated after NFC/strip with the nickname rules
    # (한글·영문·숫자 2~12, same blocklist). Sending either with mode='ai' is a 422.
    black_name: str | None = Field(default=None, max_length=24)
    white_name: str | None = Field(default=None, max_length=24)


class BoardAction(StrictModel):
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    revision: int = Field(ge=0)
    action: Literal['move', 'resign'] = 'move'
    player: Literal[1, 2]
    cell: int | None = Field(default=None, ge=0, le=224)


RequestId = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')


class RoomLook(ResponseModel):
    """Public cosmetic snapshot taken when a player sits down; never account identifiers."""
    gender: Literal['male', 'female'] = 'male'
    hair: Literal['short', 'side', 'wavy', 'bob', 'long', 'pony'] = 'short'
    outfit: OutfitId = 'basic'
    bottom: BottomId = 'navy-shorts'
    shoes: ShoesId = 'white-sneakers'
    hat: HatId = 'none'
    hair_color: HairColor = 'natural'
    eyewear: EyewearId = 'none'
    neckwear: NeckwearId = 'none'
    gloves: GlovesId = 'none'
    held: HeldId = 'none'


class RoomSeat(ResponseModel):
    nickname: str
    look: RoomLook
    skin: Skin
    ready: bool = False
    online: bool = False
    color: Literal[1, 2] | None = None
    left: bool = False
    rematch: bool = False


class RoomView(ResponseModel):
    id: str
    game: GameKind
    code: str
    status: Literal['waiting', 'playing', 'finished', 'closed']
    closed_reason: Literal['host_left', 'expired', 'left', 'inactive'] | None = None
    you: Literal[0, 1]
    seats: list[RoomSeat | None]
    match: BoardState | None = None
    revision: int
    expires_at: float | None = None
    turn_deadline: float | None = None
    # True while the player on turn has the 5-minute limit because they were seen disconnected
    # during this turn; turn_deadline already reflects it.
    turn_grace: bool = False
    server_time: float


class RoomPoll(ResponseModel):
    changed: bool
    revision: int
    server_time: float
    opponent_online: bool = False
    room: RoomView | None = None


class RoomCreate(StrictModel):
    request_id: str = RequestId
    skin: Skin = 'tiger'


class RoomJoin(StrictModel):
    code: str = Field(pattern=r'^[A-Za-z0-9]{6}$')
    skin: Skin = 'rabbit'


class RoomReady(StrictModel):
    ready: bool


class RoomEmpty(StrictModel):
    pass


class RoomAction(StrictModel):
    """No player/color field: the server derives the color from the signed-in seat."""
    request_id: str = RequestId
    revision: int = Field(ge=0)
    action: Literal['move', 'resign', 'claim'] = 'move'
    cell: int | None = Field(default=None, ge=0, le=224)
