import json
from datetime import date

import pytest

from backend.catalog import DATA, bootstrap, seed_documents, validate_board
from scripts.collect_dictionary import records


def test_release_has_attributed_reviewed_words_and_connected_private_boards():
    lexicon = json.loads((DATA/'lexicon-v1.json').read_text(encoding='utf-8'))
    entries = lexicon['records']
    assert len(entries) == len({e['answer'] for e in entries}) == 141
    assert all(e['license'] == 'CC-BY-SA-2.0-KR' and e['review_status'] == 'reviewed' for e in entries)
    assert all('ParaWordNo=' in e['source_url'] and e['answer'] not in e['clue'] for e in entries)
    docs = seed_documents(date(2026, 12, 3))
    puzzles = [(key, data) for table, key, data in docs if table == 'puzzles']
    assert len(puzzles) == 7 and puzzles[0][0] == '2026-12-03' and puzzles[-1][0] == '2026-12-09'
    assert all(p['dictionary_word_ids'] for _, p in puzzles)
    for _, puzzle in puzzles:
        validate_board(puzzle['words'])


def test_collector_excludes_examples_translations_media_and_preserves_source(tmp_path):
    path = tmp_path/'source.xml'
    path.write_text('''<LexicalResource><Lexicon><LexicalEntry val="100">
      <feat att="partOfSpeech" val="명사"/><feat att="vocabularyLevel" val="초급"/>
      <Lemma><feat att="writtenForm" val="가방"/></Lemma>
      <Sense val="1"><feat att="definition" val=" 물건을 넣어 들고 다니는 것. "/>
        <SenseExample><feat att="example" val="인용하지 않을 예문"/></SenseExample>
        <Equivalent><feat att="definition" val="foreign definition"/></Equivalent>
      </Sense><WordForm><feat att="sound" val="private.wav"/></WordForm>
    </LexicalEntry></Lexicon></LexicalResource>''', encoding='utf-8')
    entries, report = records(path)
    assert entries[0]['clue'] == '물건을 넣어 들고 다니는 것.'
    assert entries[0]['source_id'] == '100' and report['entries_read'] == 1
    assert '인용하지' not in json.dumps(entries, ensure_ascii=False)
    assert 'foreign' not in json.dumps(entries) and '.wav' not in json.dumps(entries)
    path.write_bytes(b'<!DOCTYPE x [<!ENTITY e "bad">]><x/>')
    with pytest.raises(ValueError):
        records(path)


def test_catalog_rejects_answer_leak_and_bad_crossing():
    words = json.loads((DATA/'puzzle-catalog-v1.json').read_text(encoding='utf-8'))['boards'][0]
    words[0]['clue'] = words[0]['answer']+'라는 물건'
    with pytest.raises(ValueError, match='revealing'):
        validate_board(words)


def test_bootstrap_is_dry_by_default_idempotent_and_never_overwrites():
    class Work:
        def __init__(self): self.saved = {}
        def get(self, table, key): return self.saved.get((table, key))
        def set(self, table, key, value): self.saved[table, key] = value
    class Store:
        def __init__(self): self.work = Work()
        def run(self, callback): return callback(self.work)
    store, start = Store(), date(2026, 12, 3)
    assert bootstrap(store, start)['new'] == 150 and store.work.saved == {}
    assert bootstrap(store, start, True)['new'] == 150
    assert bootstrap(store, start, True)['unchanged'] == 150
    store.work.saved['schema', 'v1']['content_hash'] = 'different-existing-content'
    with pytest.raises(ValueError, match='refusing overwrite'):
        bootstrap(store, start, True)
