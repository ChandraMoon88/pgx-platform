#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS_ON_START:-0}" = "1" ]; then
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
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

echo "Starting PharmaSafe API..."
exec gunicorn app.main:app -c gunicorn.conf.py
