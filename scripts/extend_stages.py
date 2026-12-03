"""Append stages using the released, attributed vocabulary; never rewrite stages 1–30."""
import json
from pathlib import Path

from backend.catalog import fingerprint, validate_board
from backend.generate import build, cells
from scripts.build_stages import orient

DATA = Path(__file__).resolve().parents[1]/'backend/data'


def main():
    release = json.loads((DATA/'stage-catalog-v1.json').read_text('utf-8'))
    stages = list(release['stages'])
    records = {row['answer']: row for row in release['records']}
    pool = [(row['answer'], row['clue']) for row in records.values()]
    weights = {answer: (2 if records[answer]['game_grade'] == 2 else 0) + (.7 if len(answer) == 5 else 0)
               for answer, _ in pool}
    shapes = {fingerprint(sorted(set(point for word in stage['words'] for point in cells(word)))) for stage in stages}
    answers = {fingerprint(sorted(word['answer'] for word in stage['words'])) for stage in stages}
    for number in range(31, 61):
        count = 12 + (number-31)//10
        for seed in range(300):
            words = orient(build(number*1000+seed, pool, count, weights), number)
            if len(words) != count or not any(len(w['answer']) == 4 for w in words) or not any(len(w['answer']) == 5 for w in words):
                continue
            if sum(records[w['answer']]['game_grade'] == 2 for w in words) < (count+1)//2:
                continue
            if max(sum(bool(set(cells(w)) & set(cells(other))) for other in words if other != w) for w in words) < 3:
                continue
            shape = fingerprint(sorted(set(point for word in words for point in cells(word))))
            answer_set = fingerprint(sorted(word['answer'] for word in words))
            if shape in shapes or answer_set in answers:
                continue
            validate_board(words, minimum=6)
            shapes.add(shape)
            answers.add(answer_set)
            stages.append({'id': number, 'difficulty': '도전' if number <= 45 else '심화',
                           'time_limit': 300, 'words': words})
            print(f'Stage {number}: {count} words, seed {seed}', flush=True)
            break
        else:
            raise ValueError(f'No qualifying board for stage {number}')
    result = {**release, 'version': 'stages-v2',
              'changes': '기존 검토 명사·뜻풀이와 1~30단계 보존, 31~60단계 연결형 배치 추가', 'stages': stages}
    assert result['stages'][:30] == release['stages']
    (DATA/'stage-catalog-v2.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', 'utf-8')


if __name__ == '__main__':
    main()
