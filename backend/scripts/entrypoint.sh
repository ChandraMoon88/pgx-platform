#!/bin/sh
set -eu

echo "Preparing database migration baseline..."
python scripts/prepare_migrations.py

echo "Applying database migrations..."
attempt=1
until alembic upgrade head; do
  if [ "$attempt" -ge 5 ]; then
    echo "Database migrations failed after ${attempt} attempts." >&2
    exit 1
  fi
  echo "Migration attempt ${attempt} failed; retrying in 5 seconds..." >&2
  attempt=$((attempt + 1))
  sleep 5
done

echo "Starting PharmaSafe API..."
exec gunicorn app.main:app -c gunicorn.conf.py
