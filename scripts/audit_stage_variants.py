"""Reproducible finite-cohort collision/repetition audit; no API, DB or generation."""
import argparse
import json
from collections import Counter
from itertools import pairwise

from backend.stage_variety import TOPIC_BY_ANSWER, choose_variant, normalize
from backend.stages import CATALOG, STAGES, VARIANTS


def repetition(sets):
    counts = Counter(answer for answers in sets for answer in answers)
    return {
        'unique_answers': len(counts), 'word_occurrences': sum(counts.values()),
        'max_occurrences_per_answer': max(counts.values()),
        'recent_three_overlap': sum(len(answers & set().union(*sets[max(0, i-3):i]))
                                    for i, answers in enumerate(sets)),
        'max_adjacent_overlap': max(len(a & b) for a, b in pairwise(sets)),
        'duplicate_answer_sets': len(sets)-len({tuple(sorted(s)) for s in sets}),
    }


def audit(users=128):
    by_stage = [Counter() for _ in STAGES]
    players = []
    for user in range(users):
        history, sets = {}, []
        for index, stage in enumerate(STAGES):
            variant = choose_variant(VARIANTS, stage, f'cohort-{user:03}', history)
            answers = {normalize(w['answer']) for w in variant['words']}
            sets.append(answers)
            history[str(stage['id'])] = {'signature': variant['signature'], 'answers': sorted(answers)}
            by_stage[index][variant['signature']] += 1
        players.append(repetition(sets))
    baseline = repetition([{normalize(w['answer']) for w in s['words']} for s in STAGES])
    pairs = users*(users-1)//2
    per_stage = [{'stage': i+1, 'distinct_assignments': len(counts),
                  'collision_pairs': sum(n*(n-1)//2 for n in counts.values()),
                  'pair_collision_rate': sum(n*(n-1)//2 for n in counts.values())/pairs}
                 for i, counts in enumerate(by_stage)]
    used = {w['answer'] for pool in VARIANTS['pools'].values() for v in pool for w in v['words']}
    return {
        'version': VARIANTS['version'], 'users': users, 'stages_per_user': len(STAGES),
        'cohort_ids': 'cohort-000..cohort-'+f'{users-1:03}',
        'pools': {key: len(pool) for key, pool in sorted(VARIANTS['pools'].items())},
        'total_variants': sum(map(len, VARIANTS['pools'].values())),
        'source_vocabulary': len(CATALOG['records']), 'used_vocabulary': len(used),
        'unannotated_source_answers': sorted(r['answer'] for r in CATALOG['records']
                                             if r['answer'] not in TOPIC_BY_ANSWER),
        'baseline': baseline,
        'players': {key: {'min': min(p[key] for p in players), 'max': max(p[key] for p in players),
                          'mean': sum(p[key] for p in players)/users} for key in baseline},
        'per_stage_collisions': per_stage,
        'overall_pair_collision_rate': sum(s['collision_pairs'] for s in per_stage)/(pairs*len(STAGES)),
        'limit': 'Finite 64 variants per profile; collisions across users are expected, not a global uniqueness guarantee.',
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--users', type=int, default=128)
    args = parser.parse_args()
    if args.users < 2:
        parser.error('at least two users required')
    print(json.dumps(audit(args.users), ensure_ascii=False, indent=2))
