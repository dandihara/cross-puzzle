"""Assignment persistence and finite-vocabulary semantic/grid regression contracts."""
import copy
import unicodedata
import uuid

import pytest
from fastapi.testclient import TestClient

from backend import stages
from backend.catalog import fingerprint
from backend.stage_variety import (
    TOPIC_BY_ANSWER,
    answer_signature,
    choose_variant,
    normalize,
    validate_semantics,
    validate_variant,
)
from backend.tests.test_stages import BASE, ORIGIN, start, stored, words
from backend.tests.test_stages import stage_client as stage_client  # noqa: PLC0414 -- pytest fixture export


def test_entire_catalog_passes_grid_source_semantics_and_distinct_set_checks():
    records = {r['answer']: r for r in stages.CATALOG['records']}
    assert set(records) <= set(TOPIC_BY_ANSWER)
    seen = set()
    for key, variants in stages.VARIANTS['pools'].items():
        grade, count = map(int, key.split(':'))
        assert len(variants) == 64
        for variant in variants:
            validate_variant(variant, records, grade, count)
            assert variant['signature'] not in seen
            seen.add(variant['signature'])
    assert len(seen) == 704
    assert stages.VARIANTS['source_commit'] == stages.CATALOG['source_commit']
    assert stages.VARIANTS['license'] == stages.CATALOG['license']


def test_corrupt_grid_or_unreviewed_clue_is_never_accepted():
    records = {r['answer']: r for r in stages.CATALOG['records']}
    variant = copy.deepcopy(stages.VARIANTS['pools']['0:6'][0])
    variant['words'][0]['row'] = 9
    with pytest.raises(ValueError, match='outside board'):
        validate_variant(variant, records, 0, 6)
    variant = copy.deepcopy(stages.VARIANTS['pools']['0:6'][0])
    variant['words'][0]['clue'] = '사전 선정 내용과 일치하지 않는 임의 단서.'
    with pytest.raises(ValueError, match='Unreviewed answer/clue'):
        validate_variant(variant, records, 0, 6)


@pytest.mark.parametrize('answers,message', [
    (['고무마개', '고무호스'], 'root or synonym'),
    (['가능', '가망'], 'root or synonym'),
    (['각골난망', '결초보은'], 'root or synonym'),
    (['간식', '생선', '수박'], 'Concentrated clue topics'),
])
def test_editorial_similarity_goldens(answers, message):
    records = {r['answer']: r for r in stages.CATALOG['records']}
    with pytest.raises(ValueError, match=message):
        validate_semantics([records[a] for a in answers])


def test_normalized_duplicates_and_similar_clue_goldens():
    with pytest.raises(ValueError, match='Normalized duplicate'):
        validate_semantics([{'answer': '가족사진', 'clue': 'x'},
                            {'answer': unicodedata.normalize('NFD', '가족 사진'), 'clue': 'y'}])
    with pytest.raises(ValueError, match='Similar clue wording'):
        validate_semantics([{'answer': a, 'clue': '마을의 사람들이 함께 모여 즐기는 행사.'}
                            for a in ('고양이', '수박')])
    with pytest.raises(ValueError, match='revealing clue'):
        validate_semantics([{'answer': '가족사진', 'clue': '가족 사진이라고 부르는 것.'}])


def test_actual_different_users_receive_different_puzzles(stage_client, monkeypatch):
    client, _ = stage_client
    first = start(client)
    first_set = answer_signature(words(client, first))
    # Deterministically find a different assignment, then exercise the real API for that ID.
    # UUID source is shared by both application adapters; only device creation is patched.
    for index in range(100):
        device = str(uuid.UUID(int=index+1))
        candidate = choose_variant(stages.VARIANTS, stages.STAGES[0], device, {})
        if candidate['signature'] != first_set:
            break
    else:
        pytest.fail('No cross-user diversity')
    with TestClient(client.app, headers={'origin': ORIGIN}) as other:
        with monkeypatch.context() as patch:
            patch.setattr(uuid, 'uuid4', lambda: uuid.UUID(device))
            if hasattr(uuid, 'uuid7'):
                patch.setattr(uuid, 'uuid7', lambda: uuid.UUID(device))
            other.post('/api/devices', json={}).raise_for_status()
        second = start(other)
        assert answer_signature(words(other, second)) != first_set
        assert second['puzzle']['words'] != first['puzzle']['words']
        assert 'answer' not in str(second)


def test_assignment_survives_retry_reload_restart_and_catalog_change(stage_client, monkeypatch):
    client, clock = stage_client
    body = {'request_id': str(uuid.uuid4())}
    first = client.post(BASE+'/stages/1/attempts', json=body).json()
    before = stored(client, 'stage_runs', first['id'])
    assert client.post(BASE+'/stages/1/attempts', json=body).json()['id'] == first['id']
    assert start(client)['puzzle'] == first['puzzle']
    # Simulate a release that no longer even contains this variant.
    monkeypatch.setattr(stages, 'VARIANTS', {'version': 'future-release', 'pools': {}})
    assert client.get(BASE+'/attempts/'+first['id']).json()['puzzle'] == first['puzzle']
    clock[0] += 301
    retry = start(client, retry=True, previous_attempt_id=first['id'])
    assert retry['id'] != first['id'] and retry['puzzle'] == first['puzzle']
    assert stored(client, 'stage_runs', retry['id'])['variant_id'] == before['variant_id']
    # Recreate the application over the same storage; no catalog lookup is needed.
    if hasattr(client.app.state, 'store'):
        from backend.firestore_app import create_app
        app = create_app(client.app.state.store, ORIGIN)
    else:
        from backend.main import create_app
        app = create_app(client.app.state.db_path, ORIGIN)
    app.state.clock = lambda: clock[0]
    with TestClient(app, headers={'origin': ORIGIN}, cookies=dict(client.cookies)) as restarted:
        assert start(restarted)['id'] == retry['id']
        assert start(restarted)['puzzle'] == first['puzzle']


def test_legacy_snapshot_retry_and_progress_remain_unchanged(stage_client):
    client, clock = stage_client
    run = start(client)
    device = client.get('/api/me').json()['device_id']
    original = copy.deepcopy(stages.STAGES[0]['words'])

    def legacy(row):
        row['words'] = original
        row['version'] = 'stages-v2'
        row.pop('variant_id', None)

    stored(client, 'stage_runs', run['id'], legacy)
    stored(client, 'stage_progression', device, lambda saved: saved.pop('puzzle_history'))
    key = fingerprint([device, 1])
    if hasattr(client.app.state, 'store'):
        client.app.state.store.run(lambda work: work.delete('stage_assignments', key))
    else:
        import sqlite3
        with sqlite3.connect(client.app.state.db_path) as connection:
            connection.execute("DELETE FROM stage_records WHERE bucket='stage_assignments' AND key=?", (key,))
    before = stored(client, 'stage_runs', run['id'])
    active = start(client)
    assert active['id'] == run['id']
    assert words(client, active) == original
    clock[0] += 301
    retry = start(client, retry=True, previous_attempt_id=run['id'])
    assert words(client, retry) == original
    assert retry['progress']['items'] == run['progress']['items']
    assert stored(client, 'stage_runs', run['id']) == before
    assert stored(client, 'stage_progression', device)['puzzle_history']['1']['signature'] == answer_signature(original)


def test_all_stage_assignments_have_no_duplicate_sets_and_reduce_repetition():
    # A fixed cohort independent of random API UUIDs. A repeated single word is unavoidable;
    # exact set duplicates are forbidden and recent/cumulative frequencies are measured.
    baseline = [{w['answer'] for w in stage['words']} for stage in stages.STAGES]
    baseline_recent = sum(len(answers & set().union(*baseline[max(0, i-3):i]))
                          for i, answers in enumerate(baseline))
    for user in range(16):
        history, signatures, recent_total = {}, set(), 0
        for stage in stages.STAGES:
            variant = choose_variant(stages.VARIANTS, stage, f'cohort-{user:03}', history)
            assert variant['signature'] not in signatures
            signatures.add(variant['signature'])
            answers = [normalize(w['answer']) for w in variant['words']]
            recent = {a for entry in list(history.values())[-3:] for a in entry['answers']}
            recent_total += len(set(answers) & recent)
            history[str(stage['id'])] = {'signature': variant['signature'], 'answers': answers}
        assert recent_total < baseline_recent
        # Tie-breaking is independent of map serialization order (Firestore maps may reorder).
        stage = stages.STAGES[-1]
        assert choose_variant(stages.VARIANTS, stage, f'cohort-{user:03}', history) == choose_variant(
            stages.VARIANTS, stage, f'cohort-{user:03}', dict(reversed(list(history.items()))))
