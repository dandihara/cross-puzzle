"""Immutable server-only crossword catalog and bootstrap validation."""
import hashlib
import json
import re
from datetime import timedelta
from pathlib import Path

from backend.game import board, indices

DATA = Path(__file__).with_name('data')


def validate_board(words, minimum=16):
    if not minimum <= len(words) <= 22:
        raise ValueError(f'A release board needs {minimum}–22 reviewed words')
    grid, owners, ids, answers = {}, {}, set(), set()
    for word in words:
        if word['id'] in ids or word['answer'] in answers:
            raise ValueError('Duplicate word or ID')
        ids.add(word['id'])
        answers.add(word['answer'])
        if not re.fullmatch('[가-힣]{2,5}', word['answer']) or word['answer'] in word['clue']:
            raise ValueError('Invalid answer or clue revealing its answer')
        if word['direction'] not in ('across', 'down'):
            raise ValueError('Invalid direction')
        dr, dc = (1, 0) if word['direction'] == 'down' else (0, 1)
        points = [(word['row']+i*dr, word['col']+i*dc) for i in range(len(word['answer']))]
        for point, char in zip(points, word['answer']):
            if not all(0 <= coordinate < 9 for coordinate in point):
                raise ValueError('Word outside board')
            if point in grid and (grid[point] != char or word['direction'] in owners[point]):
                raise ValueError('Invalid crossing')
            grid[point] = char
            owners.setdefault(point, set()).add(word['direction'])
    # Validate boundary/side adjacency and require one connected crossword.
    neighbours = {word['id']: set() for word in words}
    for word in words:
        dr, dc = (1, 0) if word['direction'] == 'down' else (0, 1)
        points = [(word['row']+i*dr, word['col']+i*dc) for i in range(len(word['answer']))]
        before = (points[0][0]-dr, points[0][1]-dc)
        after = (points[-1][0]+dr, points[-1][1]+dc)
        if before in grid or after in grid:
            raise ValueError('Unmarked adjacent word end')
        for r, c in points:
            if len(owners[r, c]) == 1 and ((r+dc, c+dr) in grid or (r-dc, c-dr) in grid):
                raise ValueError('Unmarked adjacent word side')
        for other in words:
            if word['id'] != other['id'] and set(indices(word)) & set(indices(other)):
                neighbours[word['id']].add(other['id'])
    visited, pending = set(), [words[0]['id']]
    while pending:
        key = pending.pop()
        if key not in visited:
            visited.add(key)
            pending.extend(neighbours[key]-visited)
    if visited != ids:
        raise ValueError('Disconnected crossword')


def fingerprint(value):
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(encoded.encode('utf-8')).hexdigest()


def seed_documents(start):
    lexicon = json.loads((DATA/'lexicon-v1.json').read_text(encoding='utf-8'))
    catalog = json.loads((DATA/'puzzle-catalog-v1.json').read_text(encoding='utf-8'))
    result = []
    for entry in lexicon['records']:
        if entry['review_status'] != 'reviewed':
            raise ValueError('Unreviewed entry in release')
        result.append(('dictionary', lexicon['version']+':'+entry['id'], entry))
    for offset, words in enumerate(catalog['boards']):
        validate_board(words)
        day = start+timedelta(days=offset)
        dictionary_answers = set(catalog['dictionary_answers'])
        result.append(('puzzles', day.isoformat(), {
            'version': catalog['version'], 'day': day.isoformat(), 'sample': False,
            'words': words, 'license': lexicon['license'],
            'source_note': catalog['source_note'],
            'dictionary_word_ids': [w['id'] for w in words if w['answer'] in dictionary_answers],
        }))
    result.append(('schema', 'v1', {'version': 1, 'namespace': 'cross_puzzle_v1',
                                  'storage': 'firestore', 'client_access': 'denied'}))
    result.append(('releases', lexicon['version'], {
        k: v for k, v in lexicon.items() if k != 'records'
    } | {'starts_on': start.isoformat(), 'puzzles': len(catalog['boards'])}))
    return [(table, key, data | {'content_hash': fingerprint(data)}) for table, key, data in result]


def stored_board(work, day):
    saved = work.get('puzzles', day.isoformat())
    return (saved['words'], saved.get('sample', False)) if saved else (board(day), True)


def progress_board(work, day, progress):
    if progress:
        if 'puzzle_snapshot' in progress:
            return progress['puzzle_snapshot'], progress['puzzle_sample']
        # Preserve pre-catalog records, whose original source was the cycling fixture.
        return board(day), True
    return stored_board(work, day)


def bootstrap(store, start, apply=False):
    documents = seed_documents(start)
    def plan(work):
        created, unchanged = 0, 0
        for table, key, content in documents:
            existing = work.get(table, key)
            if existing is not None:
                if existing.get('content_hash') != content['content_hash']:
                    raise ValueError(f'Existing content differs: {table}/{key}; refusing overwrite')
                unchanged += 1
            else:
                created += 1
                if apply:
                    work.set(table, key, content)
        return {'mode': 'apply' if apply else 'dry-run', 'new': created,
                'unchanged': unchanged, 'total': len(documents), 'starts_on': start.isoformat()}
    return store.run(plan)
