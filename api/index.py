"""Vercel API entry point. Local SQLite is intentionally unavailable in this function."""
from backend.firestore_app import create_app

app = create_app()
