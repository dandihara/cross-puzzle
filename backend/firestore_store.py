"""Server-only Firestore transactions in an isolated namespace; no client SDK writes."""
import copy
import hashlib
import json
import math
import os
import random
import re
import time

from fastapi import HTTPException
from google.api_core.exceptions import Aborted
from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore
from google.oauth2 import service_account

from backend.models import Profile


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class UnitOfWork:
    """Stage writes until every read is finished (Firestore forbids reads after writes)."""
    def __init__(self, store, transaction):
        self.store, self.transaction = store, transaction
        self.cache, self.writes = {}, {}

    def ref(self, table, key):
        return self.store.root.collection(table).document(key)

    def get(self, table, key):
        pair = table, key
        if pair in self.writes:
            return copy.deepcopy(self.writes[pair])
        if pair not in self.cache:
            snapshot = self.ref(table, key).get(transaction=self.transaction)
            self.cache[pair] = snapshot.to_dict() if snapshot.exists else None
        return copy.deepcopy(self.cache[pair])

    def set(self, table, key, value):
        self.writes[table, key] = copy.deepcopy(value)

    def delete(self, table, key):
        self.writes[table, key] = None

    def flush(self):
        for (table, key), value in self.writes.items():
            if value is None:
                self.transaction.delete(self.ref(table, key))
            else:
                self.transaction.set(self.ref(table, key), value)


class FirestoreStore:
    def __init__(self, client, namespace='cross_puzzle_v1'):
        if not re.fullmatch(r'cross_puzzle_(?:v[0-9]+|test_[a-zA-Z0-9_-]+)', namespace):
            raise ValueError('Use a dedicated cross-puzzle namespace; other application data is not a target.')
        self.client = client
        self.root = client.collection(namespace).document('arcade')

    def run(self, callback):
        @firestore.transactional
        def execute(transaction):
            work = UnitOfWork(self, transaction)
            result = callback(work)
            work.flush()
            return result
        # Fresh attempts with jitter prevent lock-step retries under hot counters.
        # The complete callback reruns, including ownership/revision/idempotency reads.
        for attempt in range(6):
            try:
                return execute(self.client.transaction(max_attempts=1))
            except (ValueError, Aborted) as error:
                if not isinstance(error, Aborted) and not isinstance(error.__cause__, Aborted):
                    raise
                if attempt == 5:
                    raise HTTPException(503, '저장이 혼잡합니다. 같은 요청으로 다시 확인해 주세요.') from None
                time.sleep(min(.03*2**attempt, .3)+random.uniform(.01,.08))

    def identify(self, work, token, now):
        if not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            raise HTTPException(401, '기기 계정을 다시 연결해 주세요.')
        session = work.get('sessions', digest(token))
        if not session or session['expires'] <= now:
            raise HTTPException(401, '기기 계정을 다시 연결해 주세요.')
        device = work.get('devices', session['device'])
        if not device or device.get('session_version', 0) != session.get('version', 0):
            raise HTTPException(401, '기기 계정을 다시 연결해 주세요.')
        return session['device'], device

    def rate(self, request, category, maximum, window, now, device=None, *, identify=None):
        ip = request.client.host if request.client else 'unknown'
        current_bucket = int(now//window)

        def count(work):
            subject_device = identify(work) if identify else device
            subjects = [digest('ip:'+ip)]
            if subject_device:
                subjects.append(digest('device:'+subject_device))
            keys = [digest(f'{category}:{subject}') for subject in subjects]
            records = [work.get('limits', key) for key in keys]
            bucket = max([current_bucket] + [record['bucket'] for record in records if record])
            counts = []
            for subject, record in zip(subjects, records):
                if record is None:
                    # Preserve the active window when adopting the per-subject key.
                    previous = work.get('limits', digest(f'{category}:{subject}:{bucket}'))
                    counts.append(previous['count'] if previous else 0)
                else:
                    counts.append(record['count'] if record['bucket'] == bucket else 0)
            if any(value >= maximum for value in counts):
                raise HTTPException(429, '요청이 많습니다. 잠시 후 다시 시도해 주세요.',
                                    headers={'Retry-After': str(max(1, math.ceil((bucket + 1)*window - now)))})
            for key, value in zip(keys, counts):
                work.set('limits', key, {'bucket': bucket, 'count': value + 1})

        self.run(count)


def profile_from_record(device, record, today):
    profile = Profile.model_validate({**record['profile'], 'device_id': device})
    from datetime import timedelta
    completed = set(record.get('completed_days', []))
    cursor = today if today.isoformat() in completed else today-timedelta(days=1)
    streak = 0
    while cursor.isoformat() in completed:
        streak += 1; cursor -= timedelta(days=1)
    profile.streak = streak
    profile.rank = '낱말 달인' if profile.xp >= 2000 else '낱말 탐험가' if profile.xp >= 500 else '낱말 새싹'
    return profile


def configured_store():
    namespace = os.environ.get('FIRESTORE_NAMESPACE', 'cross_puzzle_v1')
    if os.environ.get('VERCEL_ENV') == 'preview' and not re.fullmatch(
        r'cross_puzzle_test_[a-zA-Z0-9_-]+', namespace
    ):
        # Fail before credential parsing/client creation: Preview must never inherit
        # the production default, even when it uses the same Firebase project.
        raise RuntimeError('Vercel Preview requires an explicit cross_puzzle_test_ namespace.')
    project = os.environ.get('FIREBASE_PROJECT_ID', '')
    if not project:
        raise RuntimeError('FIREBASE_PROJECT_ID is required for durable Firestore storage.')
    if os.environ.get('FIRESTORE_EMULATOR_HOST'):
        if not project.startswith('demo-'):
            raise RuntimeError('The emulator must use an isolated demo project, never a production project ID.')
        client = firestore.Client(project=project, credentials=AnonymousCredentials())
    else:
        encoded = os.environ.get('FIREBASE_SERVICE_ACCOUNT_JSON')
        if encoded:
            try:
                info = json.loads(encoded)
                if info.get('project_id') != project:
                    raise ValueError('project mismatch')
                credentials = service_account.Credentials.from_service_account_info(info)
            except (ValueError, KeyError, TypeError):
                raise RuntimeError('Invalid server credential configuration; inspect the private deployment settings.') from None
            client = firestore.Client(project=project, credentials=credentials)
        else:
            # Local ADC or Google workload identity is supported; credentials never go to the client.
            client = firestore.Client(project=project)
    return FirestoreStore(client, namespace)
