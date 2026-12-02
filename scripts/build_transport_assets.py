"""Encode approved icon artwork losslessly for transport; preserve the source PNG."""
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / 'frontend/public/assets/playpop-icons-v1.png'
target = source.with_suffix('.webp')
original = Image.open(source).convert('RGBA')
original.save(target, format='WEBP', lossless=True, exact=True, method=6)
encoded = Image.open(target).convert('RGBA')
assert encoded.size == original.size and encoded.tobytes() == original.tobytes()
print(f'Exact RGBA match: {source.stat().st_size} -> {target.stat().st_size} bytes')
