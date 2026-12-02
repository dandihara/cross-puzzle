"""Build a small reviewed, attributed starter release from the local extraction.

The allowlist was reviewed against the first Korean definition of each chosen noun.
This is a starter selection, not an endorsement or an exhaustive dictionary.
"""
import json
from pathlib import Path

from backend.generate import build

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'backend/data'


def main():
    extracted = json.loads((ROOT / '.local/dictionary/candidates.json').read_text(encoding='utf-8'))
    source = json.loads((ROOT / '.local/dictionary/source.json').read_text(encoding='utf-8'))
    allow = (DATA / 'reviewed-words.txt').read_text(encoding='utf-8').split()
    selected = []
    for word in allow:
        options = [r for r in extracted['records'] if r['answer'] == word and r['level'] == '초급']
        if not options:
            raise ValueError(f'Reviewed entry missing: {word}')
        # Homonyms were explicitly selected by the reviewed Korean first-sense clue.
        item = options[0].copy()
        item.update(review_status='reviewed', reviewed_at='2026-12-02',
                    reviewer='Codex editorial review; not reviewed by NIKL for this game')
        selected.append(item)
    release = {
        'version': 'krdict-starter-v1', 'license': 'CC-BY-SA-2.0-KR',
        'license_url': 'https://creativecommons.org/licenses/by-sa/2.0/kr/',
        'attribution': '국립국어원 한국어기초사전; 내려받기 경유: spellcheck-ko/korean-dict-nikl (비공식 미러)',
        'policy_url': source['policy_url'], 'source_commit': source['commit'],
        'fetched_at': source['fetched_at'], 'source_files': source['files'],
        'changes': '초급 명사 첫 번째 뜻 선택, NFC·공백 정규화, 예문·번역·멀티미디어 제외, 게임용 선정·배치',
        'counts': {'source_entries': sum(r['entries_read'] for r in extracted['reports']),
                   'normalized_candidates': len(extracted['records']), 'reviewed': len(selected)},
        'records': selected,
    }
    (DATA / 'lexicon-v1.json').write_text(json.dumps(release, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    # Retain the project's authored starter words to connect varied syllables.
    # Dictionary definitions replace authored clues only for reviewed matching words.
    authored = json.loads((ROOT / 'backend/words.json').read_text(encoding='utf-8'))
    combined = dict(authored)
    combined.update({r['answer']: r['clue'] for r in selected})
    pool = list(combined.items())
    boards, seen = [], set()
    candidates = sorted((build(i, pool) for i in range(800)), key=len, reverse=True)
    for best in candidates:
        fingerprint = json.dumps(best, sort_keys=True)
        if fingerprint in seen:
            continue
        if len(best) < 16:
            raise ValueError('Insufficient connected words in starter board')
        seen.add(fingerprint)
        boards.append(best)
        print(f'Starter board {len(boards)}: {len(best)} words', flush=True)
        if len(boards) == 7:
            break
    catalog = {'version': 'krdict-starter-v1', 'sample': False, 'license': release['license'],
               'source_note': 'Reviewed NIKL definitions mixed with this repository\'s authored starter clues.',
               'dictionary_answers': [r['answer'] for r in selected], 'boards': boards}
    (DATA / 'puzzle-catalog-v1.json').write_text(json.dumps(catalog, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(release['counts']))


if __name__ == '__main__':
    main()
