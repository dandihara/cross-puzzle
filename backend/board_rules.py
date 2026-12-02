"""Server-authoritative freestyle Gomoku and Othello. No model calls or random AI."""
from fastapi import HTTPException

from backend.board_models import BoardEvent, BoardState

AXES = [(0, 1), (1, 0), (1, 1), (1, -1)]
DIRECTIONS = [(r, c) for r in (-1, 0, 1) for c in (-1, 0, 1) if r or c]


def flips(board: list[int], cell: int, player: int) -> list[int]:
    if not 0 <= cell < 64 or board[cell]:
        return []
    row, col = divmod(cell, 8)
    captured = []
    for dr, dc in DIRECTIONS:
        r, c, line = row+dr, col+dc, []
        while 0 <= r < 8 and 0 <= c < 8 and board[r*8+c] == 3-player:
            line.append(r*8+c)
            r, c = r+dr, c+dc
        if line and 0 <= r < 8 and 0 <= c < 8 and board[r*8+c] == player:
            captured.extend(line)
    return captured


def legal(game: str, board: list[int], player: int) -> list[int]:
    if game == 'gomoku':
        return [i for i, value in enumerate(board) if not value]
    return [i for i in range(64) if flips(board, i, player)]


def line_win(board: list[int], cell: int, player: int) -> list[int]:
    row, col = divmod(cell, 15)
    for dr, dc in AXES:
        line = [cell]
        for sign in (-1, 1):
            r, c = row+sign*dr, col+sign*dc
            while 0 <= r < 15 and 0 <= c < 15 and board[r*15+c] == player:
                line.append(r*15+c)
                r, c = r+sign*dr, c+sign*dc
        if len(line) >= 5:
            return sorted(line)
    return []


def place(state: BoardState, cell: int, player: int) -> None:
    if state.status != 'playing':
        raise HTTPException(409, '끝난 대국에는 둘 수 없습니다.')
    if player != state.turn:
        raise HTTPException(409, '자신의 차례를 기다려 주세요.')
    if not 0 <= cell < state.size**2 or state.board[cell]:
        raise HTTPException(422, '빈 칸을 골라 주세요.')
    captured = flips(state.board, cell, player) if state.game == 'reversi' else []
    if state.game == 'reversi' and not captured:
        raise HTTPException(422, '상대 돌을 뒤집을 수 있는 칸에 놓아 주세요.')
    state.board[cell] = player
    for index in captured:
        state.board[index] = player
    state.history.append(BoardEvent(kind='move', player=player, cell=cell, flipped=captured))
    state.moves += 1
    state.last_move = cell
    if state.game == 'gomoku':
        state.winning_cells = line_win(state.board, cell, player)
        if state.winning_cells:
            state.status, state.winner, state.reason = 'finished', player, 'line'
        elif all(state.board):
            state.status, state.winner, state.reason = 'finished', 0, 'draw'
        else:
            state.turn = 3-player
    else:
        other = 3-player
        if legal(state.game, state.board, other):
            state.turn = other
        elif legal(state.game, state.board, player):
            state.history.append(BoardEvent(kind='pass', player=other))
            state.turn = player
        else:
            black, white = state.board.count(1), state.board.count(2)
            state.status = 'finished'
            state.winner = 0 if black == white else 1 if black > white else 2
            state.reason = 'count'
    state.legal_moves = legal(state.game, state.board, state.turn) if state.status == 'playing' else []


def gomoku_potential(board: list[int], cell: int, player: int) -> int:
    """Evaluate bounded five-cell windows through a candidate, including broken threats."""
    row, col = divmod(cell, 15)
    score = 0
    for dr, dc in AXES:
        for offset in range(-4, 1):
            points = [(row+(offset+i)*dr, col+(offset+i)*dc) for i in range(5)]
            if not all(0 <= r < 15 and 0 <= c < 15 for r, c in points):
                continue
            values = [board[r*15+c] for r, c in points]
            if 3-player not in values:
                score += [0, 2, 18, 160, 4000, 1000000][values.count(player)]
    return score


def choose_move(state: BoardState) -> int:
    player, board = state.turn, state.board
    choices = legal(state.game, board, player)
    if not choices:
        raise RuntimeError('AI called without a legal move')
    if state.game == 'gomoku':
        occupied = [i for i, value in enumerate(board) if value]
        if not occupied:
            return 112
        candidates = [i for i in choices if any(
            max(abs(i//15-j//15), abs(i%15-j%15)) <= 2 for j in occupied)]
        for side in (player, 3-player):
            for cell in candidates:
                trial = board.copy()
                trial[cell] = side
                if line_win(trial, cell, side):
                    return cell

        def value(cell):
            attack, defense = board.copy(), board.copy()
            attack[cell], defense[cell] = player, 3-player
            return (gomoku_potential(attack, cell, player)*10
                    + gomoku_potential(defense, cell, 3-player)*11
                    - abs(cell//15-7)-abs(cell%15-7), -cell)

        return max(candidates, key=value)

    corners = (0, 7, 56, 63)
    danger = {0: (1, 8, 9), 7: (6, 14, 15), 56: (48, 49, 57), 63: (54, 55, 62)}

    def value(cell):
        trial = board.copy()
        captured = flips(trial, cell, player)
        trial[cell] = player
        for index in captured:
            trial[index] = player
        own_moves, other_moves = legal('reversi', trial, player), legal('reversi', trial, 3-player)
        difference = trial.count(player)-trial.count(3-player)
        if not own_moves and not other_moves:
            return (100000 * (1 if difference > 0 else -1 if difference < 0 else 0), -cell)
        score = (10000 if cell in corners else 0) + 15*(len(own_moves)-len(other_moves))
        score += difference * (12 if trial.count(0) < 14 else 1)
        for corner, neighbors in danger.items():
            if not board[corner] and cell in neighbors:
                score -= 1500 if cell in (9, 14, 49, 54) else 700
        return score, -cell

    return max(choices, key=value)


def computer_turns(state: BoardState) -> None:
    # Each iteration adds a stone. Forced human passes may yield repeated computer turns.
    for _ in range(state.size**2):
        if state.mode != 'ai' or state.status != 'playing' or state.turn == state.human_color:
            return
        place(state, choose_move(state), state.turn)
    raise RuntimeError('Computer turn bound exceeded')
