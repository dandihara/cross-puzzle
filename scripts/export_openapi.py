"""Export the API contract without creating the development database."""
import json
import tempfile
from pathlib import Path

from backend.main import create_app

with tempfile.TemporaryDirectory() as folder:
    schema = create_app(Path(folder) / 'schema.sqlite3').openapi()
    target = Path(__file__).resolve().parents[1] / 'frontend/openapi.json'
    target.write_text(json.dumps(schema, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(f'Exported {len(schema["paths"])} paths')
