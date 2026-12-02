"""Explicit one-job Sonilo pilot; credentials and task receipts stay in .local.

Read-only: python scripts/sonilo_audio.py poll lobby
Submit once: python scripts/sonilo_audio.py start lobby
No automatic resubmission, purchases, top-ups or audio generation at import time.
"""
import argparse
import json
import os
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / '.local' / 'sonilo'
JOBS = {
    'lobby': ('text-to-music', {
        'prompt': 'Original instrumental music for a cute Korean casual board-game clubhouse. '
        'Early 2000s online-game nostalgia with clean modern production. Warm electric piano, '
        'soft playful plucked synth, rounded bass, light electronic percussion. Bright, cozy, '
        'friendly, unhurried 104 BPM. Sparse memorable original melody, restrained dynamics. '
        'No vocals, no speech, no sound effects, no dramatic intro or ending. Loop-friendly '
        'steady arrangement. Do not quote any existing song or game soundtrack.',
        'duration': '30', 'mode': 'async', 'output_format': 'wav', 'variants_num': '1',
    }),
    'placement': ('text-to-sfx', {
        'prompt': 'One isolated cute tactile board-game stone placement: a dry rounded wooden '
        'tick with a tiny soft bubble pop. Immediate attack, very short gentle decay. '
        'One event only, clean silence afterward. No music, no voice, no ambience, no harsh treble.',
        'duration': '1', 'audio_format': 'wav',
    }),
}


def credentials():
    key = os.environ.get('SONILO_API_KEY', '')
    path = ROOT / '.local' / 'sonilo.env'
    if not key and path.exists():
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            if line.strip().startswith('SONILO_API_KEY='):
                key = line.split('=', 1)[1].strip().strip('\"\'')
    if not key:
        raise SystemExit('Configure SONILO_API_KEY in .local/sonilo.env; never pass it on the command line.')
    return key


def request(client, method, path, **kwargs):
    try:
        response = client.request(method, path, **kwargs)
    except httpx.HTTPError:
        raise SystemExit('Network response uncertain. Do not resubmit; inspect the task dashboard first.') from None
    if not response.is_success:
        raise SystemExit(f'Sonilo HTTP {response.status_code}; stopped without retry or top-up.')
    return response.json()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['start', 'poll'])
    parser.add_argument('job', choices=JOBS)
    args = parser.parse_args()
    PRIVATE.mkdir(parents=True, exist_ok=True)
    receipt = PRIVATE / f'{args.job}.json'
    endpoint, fields = JOBS[args.job]
    with httpx.Client(base_url='https://api.sonilo.com/v1/',
                      headers={'Authorization': 'Bearer ' + credentials()}, timeout=60) as client:
        if args.action == 'start':
            if receipt.exists():
                raise SystemExit('Receipt already exists; use poll. Never automatically submit another job.')
            services = request(client, 'GET', 'account/services')
            trial = services.get('trial', {}).get(endpoint.replace('-', '_'), {})
            if not isinstance(trial.get('remaining'), int) or trial['remaining'] < 1:
                raise SystemExit('No verified free trial remaining; stopped before submitting.')
            # Exclusive creation also prevents two processes from spending the same pilot allowance.
            with receipt.open('x', encoding='utf-8') as handle:
                json.dump({'state': 'submission_pending', 'endpoint': endpoint, 'fields': fields}, handle)
            result = request(client, 'POST', endpoint, data=fields)
            task_id = result.get('task_id')
            if not task_id:
                raise SystemExit('No task ID returned; inspect dashboard, do not resubmit.')
            receipt.write_text(json.dumps({'task_id': task_id, 'endpoint': endpoint,
                                          'fields': fields, 'state': 'submitted'}, indent=2), encoding='utf-8')
            print(f'{args.job}: task submitted; use poll to retrieve it.')
            return
        record = json.loads(receipt.read_text(encoding='utf-8'))
        if not record.get('task_id'):
            raise SystemExit('Submission uncertain; inspect dashboard before any further generation.')
        result = request(client, 'GET', 'tasks/' + record['task_id'])
        record['result'] = result
        receipt.write_text(json.dumps(record, indent=2), encoding='utf-8')
        status = result.get('status')
        print(f'{args.job}: {status}')
        if status not in ('succeeded', 'completed'):
            return
        outputs = result.get('audio', [])
        if isinstance(outputs, dict):
            outputs = [outputs]
        if not outputs:
            raise SystemExit('Task has no audio result; do not create substitute files.')
        # Download with a separate unauthenticated client: never send the API key to a media host.
        with httpx.Client(timeout=120, follow_redirects=True) as media:
            for index, output in enumerate(outputs):
                destination = PRIVATE / f'{args.job}-{index}.wav'
                if destination.exists():
                    print(f'Already downloaded: {destination.name}')
                    continue
                response = media.get(output['url'])
                response.raise_for_status()
                content = response.content
                if content[:4] != b'RIFF' or content[8:12] != b'WAVE':
                    raise SystemExit('Expected WAV bytes; stopped before saving an invalid audio file.')
                destination.write_bytes(content)
                print(f'Saved {destination.name}: {len(content)} bytes')


if __name__ == '__main__':
    main()
