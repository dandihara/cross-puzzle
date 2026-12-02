"""Fetch only the three pinned, hashed XML inputs declared in the starter manifest."""
import hashlib
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    release = json.loads((ROOT/'backend/data/lexicon-v1.json').read_text(encoding='utf-8'))
    target = ROOT/'.local/dictionary'
    target.mkdir(parents=True, exist_ok=True)
    for item in release['source_files']:
        name, url = item['name'], item['mirror_url']
        prefix = 'https://raw.githubusercontent.com/spellcheck-ko/korean-dict-nikl/'
        if Path(name).name != name or not url.startswith(prefix+release['source_commit']+'/krdict/'):
            raise ValueError('Unexpected source manifest URL or path')
        destination = target/name
        if destination.exists():
            if hashlib.sha256(destination.read_bytes()).hexdigest() != item['sha256']:
                raise ValueError(f'Existing input differs; preserve it and inspect manually: {name}')
            print(f'{name}: verified cached input')
            continue
        partial = target/(name+'.part')
        digest, size = hashlib.sha256(), 0
        request = urllib.request.Request(url, headers={'User-Agent': 'cross-puzzle-starter-data/1.0'})
        with urllib.request.urlopen(request, timeout=60) as response, partial.open('wb') as output:
            while chunk := response.read(1024*1024):
                size += len(chunk)
                if size > item['bytes']:
                    raise ValueError('Source exceeds its pinned size')
                digest.update(chunk)
                output.write(chunk)
        if size != item['bytes'] or digest.hexdigest() != item['sha256']:
            raise ValueError('Source hash/size mismatch; do not import the partial file')
        partial.replace(destination)
        print(f'{name}: downloaded and verified')
    source = {'files': release['source_files'], 'commit': release['source_commit'],
              'policy_url': release['policy_url'], 'fetched_at': release['fetched_at']}
    (target/'source.json').write_text(json.dumps(source, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
