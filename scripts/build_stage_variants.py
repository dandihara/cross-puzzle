"""Offline only: build finite, semantically filtered, attributed stage variants."""
import json
import random
from pathlib import Path

from backend.catalog import fingerprint
from backend.generate import build
from backend.stage_variety import (
    TOPIC_BY_ANSWER,
    VARIANT_VERSION,
    answer_signature,
    profile_key,
    related,
    validate_variant,
)
from scripts.build_stages import orient

DATA = Path(__file__).resolve().parents[1]/'backend/data'


def main():
    catalog = json.loads((DATA/'stage-catalog-v2.json').read_text('utf-8'))
    records = {row['answer']: row for row in catalog['records']}
    pools, signatures = {}, set()
    for key in sorted({profile_key(s) for s in catalog['stages']}):
        grade, count = map(int, key.split(':'))
        source = [r for r in records.values() if r['game_grade'] <= grade and r['answer'] in TOPIC_BY_ANSWER]
        variants = []
        for seed in range(4000):
            # Keep the original geometric seed schedule; version the released
            # pool separately so sense corrections do not gratuitously reshuffle layouts.
            rng = random.Random(f'stage-variety-v1:{key}:{seed}')
            selected = sorted(source, key=lambda r: r['answer'])
            rng.shuffle(selected)
            pool = [(r['answer'], r['clue']) for r in selected]
            weights = {r['answer']: (2 if grade and r['game_grade'] == grade else 0)
                       + (.7 if grade and len(r['answer']) == 5 else 0) for r in selected}
            def accept(answer, placed):
                return (sum(TOPIC_BY_ANSWER[w['answer']] == TOPIC_BY_ANSWER[answer]
                            for w in placed) < 2
                        and not any(related(answer, w['answer']) for w in placed))
            words = orient(build(seed, pool, count, weights, accept), seed)
            variant = {'id': fingerprint(words), 'signature': answer_signature(words), 'words': words}
            try:
                validate_variant(variant, records, grade, count)
            except ValueError:
                continue
            if variant['signature'] in signatures:
                continue
            signatures.add(variant['signature'])
            variants.append(variant)
            if len(variants) == 64:
                break
        if len(variants) != 64:
            raise ValueError(f'Only {len(variants)} variants for {key}')
        pools[key] = variants
        print(f'{key}: {len(variants)} variants, last seed {seed}', flush=True)
    release = {k: catalog[k] for k in ('license', 'attribution', 'source_commit')}
    release.update(version=VARIANT_VERSION, base_version=catalog['version'],
                   changes='기존 선정 어휘·단서 보존; 선택된 사전 뜻 기준 분류·유사어 교정 후 연결 격자 생성',
                   policy='backend.stage_variety', pools=pools)
    (DATA/f'{VARIANT_VERSION}.json').write_text(json.dumps(release, ensure_ascii=False, indent=2)+'\n', 'utf-8')


if __name__ == '__main__':
    main()
