"""Create a clean, ignored local source snapshot, including reviewed uncommitted files.

Uses Git's ignore rules and never copies local DBs, credentials, or node_modules.
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
local = root / '.local'
local.mkdir(exist_ok=True)
target = Path(tempfile.mkdtemp(prefix='source-check-', dir=local))
paths = subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others',
                                 '--exclude-standard'], cwd=root).decode('utf-8').split('\0')
count = 0
for relative in set(paths):
    if not relative:
        continue
    source = (root / relative).resolve()
    destination = (target / relative).resolve()
    if not source.is_relative_to(root) or not destination.is_relative_to(target):
        raise ValueError('Source path escaped checkout')
    if source.is_file():
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
        count += 1
print(f'{count} files exported to {target}')
