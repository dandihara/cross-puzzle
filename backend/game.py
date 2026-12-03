"""Pure crossword rules, shared by API and offline validation tests."""
import json
import re
import unicodedata
from datetime import date
from pathlib import Path

from fastapi import HTTPException

from backend.models import Action, Progress, Puzzle, Word

BOARDS = json.loads(Path(__file__).with_name('puzzles.json').read_text(encoding='utf-8'))
CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
RULES = {'syllable_points': 400, 'max_combo': 5, 'hint_factor': 0.5,
         'bonus_seconds': 600, 'bonus_per_second': 10}


def normalize(text: str) -> str:
    return unicodedata.normalize('NFC', text.strip())


NICKNAME_PATTERN = re.compile(r'[가-힣a-zA-Z0-9]{2,12}')
NICKNAME_BLOCKLIST = ('관리자', '운영자', 'admin', '씨발', '시발', '병신', 'fuck', 'sex')


def nickname_problem(name: str) -> str | None:
    """Return None for an allowed (already normalized) display name, else 'format' or 'word'.

    Shared by profile nicknames and same-device board player names so the rules never drift.
    """
    if not NICKNAME_PATTERN.fullmatch(name):
        return 'format'
    if any(bad in name.lower() for bad in NICKNAME_BLOCKLIST):
        return 'word'
    return None


def board(day: date) -> list[dict]:
    return BOARDS[day.toordinal() % len(BOARDS)]


def public_puzzle(day: date, words=None, sample=True) -> Puzzle:
    return Puzzle(date=day.isoformat(), sample=sample, words=[Word(**{k: v for k, v in w.items()
                  if k != 'answer'}, length=len(w['answer'])) for w in (board(day) if words is None else words)])


def indices(word: dict) -> list[int]:
    return [(word['row'] + (i if word['direction'] == 'down' else 0)) * 9
            + word['col'] + (i if word['direction'] == 'across' else 0)
            for i in range(len(word['answer']))]


def tick(p: Progress, now: float) -> Progress:
    if p.started_at is not None and not p.completed:
        p.elapsed_seconds = max(0, int(now - p.started_at))
    return p


def apply(p: Progress, action: Action, day: date, now: float, words=None) -> Progress:
    words = board(day) if words is None else words
    word = next((w for w in words if w['id'] == action.word_id), None)
    if not word:
        raise HTTPException(422, '알 수 없는 문제입니다.')
    if p.completed:
        raise HTTPException(409, '이미 완성한 퍼즐입니다.')
    if word['id'] in p.solved:
        raise HTTPException(409, '이미 맞힌 낱말입니다.')
    guess = normalize(action.guess)
    if len(guess) > len(word['answer']):
        raise HTTPException(422, '낱말의 칸 수보다 길게 입력할 수 없습니다.')
    if guess and any(not ('가' <= ch <= '힣') for ch in guess):
        raise HTTPException(422, '한글 음절을 입력해 주세요.')
    if action.action == 'submit' and len(guess) != len(word['answer']):
        raise HTTPException(422, '모든 음절을 입력해 주세요.')
    if p.started_at is None and (guess or action.action != 'draft'):
        p.started_at = now
    tick(p, now)
    p.last_correct = None

    def log(message):
        p.logs = (p.logs + [message])[-30:]

    def solve(w, advance_combo=True):
        multiplier = p.combo
        points = int(len(w['answer']) * RULES['syllable_points'] * multiplier
                     * (RULES['hint_factor'] if w['id'] in p.hinted else 1))
        p.score += points
        if advance_combo:
            p.combo = min(RULES['max_combo'], p.combo + 1)
        p.solved.append(w['id'])
        p.drafts.pop(w['id'], None)
        for cell, char in zip(indices(w), w['answer']):
            p.revealed[str(cell)] = char
        log(f"[정답] {w['number']}번 {'가로' if w['direction'] == 'across' else '세로'} +{points:,}점")
        if multiplier > 1:
            log(f'[콤보] x{multiplier} 연속 정답!')

    if action.action == 'draft':
        p.drafts[word['id']] = guess
    elif action.action == 'submit':
        p.drafts[word['id']] = guess
        p.last_correct = guess == word['answer']
        if p.last_correct:
            solve(word)
        else:
            p.drafts.pop(word['id'], None)
            p.combo = 1
            log('[알림] 아쉬워요! 다시 생각해 보세요.')
    else:
        kind = action.action
        if getattr(p.items, kind) <= 0:
            raise HTTPException(409, '남은 아이템이 없습니다.')
        if kind == 'initial' and word['id'] in p.initials:
            raise HTTPException(409, '이미 초성을 확인한 낱말입니다.')
        if kind == 'letter':
            if action.cell not in indices(word):
                raise HTTPException(422, '선택한 낱말의 칸을 지정해 주세요.')
            if str(action.cell) in p.revealed:
                raise HTTPException(409, '이미 열린 칸입니다.')
        setattr(p.items, kind, getattr(p.items, kind) - 1)
        p.combo = 1
        p.hints_used += 1
        if word['id'] not in p.hinted:
            p.hinted.append(word['id'])
        if kind == 'initial':
            p.initials[word['id']] = ''.join(CHO[(ord(ch) - 0xAC00) // 588]
                                             for ch in word['answer'])
        else:
            targets = indices(word) if kind == 'word' else [action.cell]
            for cell in targets:
                p.revealed[str(cell)] = word['answer'][indices(word).index(cell)]
            # Revealed letters also assist crossing words; mark those for the hint discount.
            for w in words:
                if (w['id'] not in p.solved and w['id'] not in p.hinted
                        and set(indices(w)) & set(targets)):
                    p.hinted.append(w['id'])
            if kind == 'word':
                solve(word, advance_combo=False)
        label = {'initial': '초성 보기', 'letter': '글자 열기', 'word': '단어 열기'}[kind]
        log(f'[아이템] {label} 사용 · 콤보 초기화')
    if len(p.solved) == len(words):
        p.completed = True
        bonus = max(0, RULES['bonus_seconds'] - p.elapsed_seconds) * RULES['bonus_per_second']
        p.score += bonus
        p.stars = 3 if p.elapsed_seconds <= 300 and p.hints_used == 0 else (
            2 if p.elapsed_seconds <= 600 and p.hints_used <= 2 else 1)
        p.xp_awarded = 100 + 50 * p.stars
        log(f'[알림] 오늘 한 판 완성! 시간 보너스 +{bonus:,}점')
    return p
