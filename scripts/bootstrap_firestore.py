"""Idempotent, no-delete initial game data registration. Dry run is the default."""
import argparse
import json
import os
from datetime import date

from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore
from google.oauth2 import service_account

from backend.catalog import bootstrap
from backend.firestore_store import FirestoreStore


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True)
    parser.add_argument('--credentials', help='Private local JSON path; never logged or copied')
    parser.add_argument('--namespace', default='cross_puzzle_v1')
    parser.add_argument('--start', required=True, type=date.fromisoformat)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if os.getenv('FIRESTORE_EMULATOR_HOST'):
        if not args.project.startswith('demo-'):
            raise SystemExit('Emulator may use demo projects only')
        credentials = AnonymousCredentials()
    elif args.credentials:
        credentials = service_account.Credentials.from_service_account_file(args.credentials)
        if credentials.project_id != args.project:
            raise SystemExit('Credential/project mismatch')
    else:
        raise SystemExit('Explicit credentials required for a cloud bootstrap')
    client = firestore.Client(project=args.project, credentials=credentials)
    try:
        print(json.dumps(bootstrap(FirestoreStore(client, args.namespace), args.start, args.apply)))
    finally:
        client.close()


if __name__ == '__main__':
    main()
