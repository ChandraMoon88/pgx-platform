#!/bin/sh
set -eu

echo "Applying database migrations..."
alembic upgrade head

echo "Starting PharmaSafe API..."
exec gunicorn app.main:app -c gunicorn.conf.py
