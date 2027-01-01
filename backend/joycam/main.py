"""Uvicorn entry point: uvicorn joycam.main:app"""
import os

from .app import create_app

# Production runs Alembic first (see Dockerfile); local development creates tables directly.
app = create_app(create_tables=os.getenv("JOYCAM_CREATE_TABLES", "1") == "1")
