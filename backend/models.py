from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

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


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid')


class ResponseModel(BaseModel):
    # These defaults are always serialized; generated clients must not treat them as absent.
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class Word(ResponseModel):
    id: str
    number: int
    row: int
    col: int
    direction: Literal['across', 'down']
    length: int
    clue: str


class Puzzle(ResponseModel):
    date: str
    size: int = 9
    sample: bool = True
    words: list[Word]


class Items(ResponseModel):
    initial: int = 2
    letter: int = 1
    word: int = 0


class Progress(ResponseModel):
    revision: int = 0
    drafts: dict[str, str] = Field(default_factory=dict)
    solved: list[str] = Field(default_factory=list)
    hinted: list[str] = Field(default_factory=list)
    revealed: dict[str, str] = Field(default_factory=dict)
    initials: dict[str, str] = Field(default_factory=dict)
    score: int = 0
    combo: int = 1
    hints_used: int = 0
    items: Items = Field(default_factory=Items)
    started_at: float | None = None
    elapsed_seconds: int = 0
    completed: bool = False
    stars: int = 0
    xp_awarded: int = 0
    logs: list[str] = Field(default_factory=list)
    last_correct: bool | None = None


class Action(StrictModel):
    revision: int = Field(ge=0)
    request_id: str = Field(min_length=8, max_length=80, pattern=r'^[a-zA-Z0-9-]+$')
    action: Literal['draft', 'submit', 'initial', 'letter', 'word']
    word_id: str = Field(min_length=2, max_length=5)
    guess: str = Field(default='', max_length=30)
    cell: int | None = Field(default=None, ge=0, le=80)


class Profile(ResponseModel):
    device_id: str
    nickname: str
    needs_onboarding: bool = False
    xp: int = 0
    streak: int = 0
    rank: str = '낱말 새싹'
    frame: Literal['blue', 'pink', 'mint', 'gold'] = 'blue'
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


class ProfileUpdate(StrictModel):
    nickname: str | None = Field(default=None, min_length=2, max_length=12)
    frame: Literal['blue', 'pink', 'mint', 'gold'] | None = None
    gender: Literal['male', 'female'] | None = None
    hair: Literal['short', 'side', 'wavy', 'bob', 'long', 'pony'] | None = None
    outfit: OutfitId | None = None
    bottom: BottomId | None = None
    shoes: ShoesId | None = None
    hat: HatId | None = None
    hair_color: HairColor | None = None
    eyewear: EyewearId | None = None
    neckwear: NeckwearId | None = None
    gloves: GlovesId | None = None
    held: HeldId | None = None


class Onboarding(StrictModel):
    nickname: str = Field(min_length=2, max_length=12)
    gender: Literal['male', 'female']


class Redeem(StrictModel):
    code: str = Field(pattern=r'^[A-Z0-9]{12}$')


class LinkCode(ResponseModel):
    code: str
    expires_at: float
