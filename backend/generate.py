"""Offline, deterministic crossing search. Input clues are authored in this repository."""
import json
import random
from pathlib import Path

SIZE = 9
ROOT = Path(__file__).parent


def cells(word):
    return [(word['row'] + (i if word['direction'] == 'down' else 0),
             word['col'] + (i if word['direction'] == 'across' else 0))
            for i in range(len(word['answer']))]


def build(seed, pool, max_words=22, weights=None, accept=None):
    rng = random.Random(seed)
    grid, used, placed = {}, {}, []

    def candidate(answer, row, col, direction):
        w = {'answer': answer, 'row': row, 'col': col, 'direction': direction}
        points = cells(w)
        dr, dc = (1, 0) if direction == 'down' else (0, 1)
        if any(not (0 <= r < SIZE and 0 <= c < SIZE) for r, c in points):
            return None
        if (row-dr, col-dc) in grid or (points[-1][0]+dr, points[-1][1]+dc) in grid:
            return None
        crosses = 0
        for (r, c), ch in zip(points, answer):
            if (r, c) in grid:
                if grid[r, c] != ch or direction in used[r, c]:
                    return None
                crosses += 1
            elif (r-dc, c-dr) in grid or (r+dc, c+dr) in grid:
                return None
        if placed and not crosses:
            return None
        return w, crosses

    remaining = pool[:]
    rng.shuffle(remaining)
    # Greedy search with many seeds is sufficient for this deliberately small fixture pool.
    while remaining and len(placed) < max_words:
        options = []
        for answer, clue in remaining:
            if accept is not None and not accept(answer, placed):
                continue
            for direction in ('across', 'down'):
                positions = ({(SIZE//2, (SIZE-len(answer))//2)} if direction == 'across'
                             else {((SIZE-len(answer))//2, SIZE//2)}) if not placed else set()
                for (r, c), char in grid.items():
                    for i, ch in enumerate(answer):
                        if ch == char:
                            positions.add((r-i if direction == 'down' else r,
                                           c-i if direction == 'across' else c))
                for r, c in sorted(positions):
                    result = candidate(answer, r, c, direction)
                    if result:
                        w, crosses = result
                        options.append((crosses + rng.random() * 1.5 + (weights or {}).get(answer, 0), w, clue))
        if not options:
            break
        _, word, clue = max(options, key=lambda x: x[0])
        word['clue'] = clue
        placed.append(word)
        for point, ch in zip(cells(word), word['answer']):
            grid[point] = ch
            used.setdefault(point, set()).add(word['direction'])
        remaining = [pair for pair in remaining if pair[0] != word['answer']]
    starts = sorted({(w['row'], w['col']) for w in placed})
    for w in placed:
        w['number'] = starts.index((w['row'], w['col'])) + 1
        w['id'] = f"{w['number']}{'a' if w['direction'] == 'across' else 'd'}"
    return sorted(placed, key=lambda w: (w['number'], w['direction']))


if __name__ == '__main__':
    pool = json.loads((ROOT / 'words.json').read_text(encoding='utf-8'))
    boards = []
    for day in range(7):
        candidates = [build(day * 1000 + i, pool) for i in range(600)]
        board = max(candidates, key=len)
        boards.append(board)
        print(f'Board {day+1}: {len(board)} words')
    (ROOT / 'puzzles.json').write_text(json.dumps(boards, ensure_ascii=False, indent=2),
                                      encoding='utf-8')
