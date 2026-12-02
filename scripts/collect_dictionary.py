"""Normalize downloaded NIKL LMF XML without importing examples or media.

Inputs stay under .local; reviewed selections and their attribution are versioned separately.
The pinned download manifest documents the unofficial redistribution used for retrieval.
"""
import argparse
import hashlib
import json
import re
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path


def records(path):
    raw = Path(path).read_bytes()
    if len(raw) > 100_000_000 or b'<!ENTITY' in raw:
        raise ValueError('Unexpected XML input size or entity declaration')
    text = raw.decode('utf-8')
    # One upstream translation contains U+0008. Keep original bytes/hash intact;
    # remove XML-1.0-invalid controls only from the parsing view.
    clean, removed = re.subn(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', text)
    root = ET.fromstring(clean)
    found = []
    entries = root.findall('.//LexicalEntry')
    for entry in entries:
        features = {f.get('att'): f.get('val') for f in entry.findall('feat')}
        lemma = entry.find('Lemma/feat[@att="writtenForm"]')
        if lemma is None:
            continue
        word = unicodedata.normalize('NFC', lemma.get('val', '').strip())
        if not re.fullmatch('[가-힣]{2,5}', word) or features.get('partOfSpeech') != '명사':
            continue
        sense = entry.find('Sense')
        definition = None if sense is None else sense.find('feat[@att="definition"]')
        if definition is None:
            continue
        clue = ' '.join(unicodedata.normalize('NFC', definition.get('val', '')).split())
        if not 4 <= len(clue) <= 110 or word in clue:
            continue
        entry_id = entry.get('val')
        found.append({
            'id': f'krdict-{entry_id}-{sense.get("val")}', 'answer': word, 'clue': clue,
            'level': features.get('vocabularyLevel', ''), 'part_of_speech': '명사',
            'source_id': entry_id, 'sense_id': sense.get('val'),
            'source_url': f'https://krdict.korean.go.kr/kor/dicSearch/SearchView?ParaWordNo={entry_id}',
            'license': 'CC-BY-SA-2.0-KR', 'review_status': 'candidate',
        })
    return found, {'input': Path(path).name, 'sha256': hashlib.sha256(raw).hexdigest(),
                   'entries_read': len(entries), 'invalid_controls_removed': removed,
                   'candidate_senses': len(found)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', nargs='+', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    unique, reports = {}, []
    for path in args.inputs:
        items, report = records(path)
        reports.append(report)
        for item in items:
            unique[item['id']] = item
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({'reports': reports, 'records': list(unique.values())},
                                     ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'reports': reports, 'unique_candidates': len(unique)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
