import os

if os.getenv('NATMAL_STORAGE') == 'firestore':
    from backend.firestore_app import create_app
elif os.getenv('VERCEL'):
    raise RuntimeError('Vercel requires durable Firestore storage; local SQLite is disabled.')
else:
    from backend.main import create_app

app = create_app()
