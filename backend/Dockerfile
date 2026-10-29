# Multi-stage build -- keeps the final image small by separating
# the ETL/build-time dependencies from the runtime image.

# ---- Stage 1: builder ----------------------------------
FROM python:3.12-slim AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev libffi-dev && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --upgrade pip && \
    pip wheel --no-cache-dir --wheel-dir /wheels -r requirements.txt

# ---- Stage 2: runtime ----------------------------------
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 curl && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
COPY --from=builder /wheels /wheels

RUN pip install --no-cache-dir --no-index \
    --find-links=/wheels \
    -r requirements.txt && \
    rm -rf /wheels

# Copy application source
COPY app/         ./app/
COPY etl/         ./etl/
COPY scripts/     ./scripts/
COPY gunicorn.conf.py .
COPY alembic ./alembic
COPY alembic.ini .

RUN addgroup --system app && adduser --system --ingroup app appuser && \
    chmod +x /app/scripts/entrypoint.sh && \
    chown -R appuser:app /app

USER appuser

EXPOSE 8000

ENTRYPOINT ["/app/scripts/entrypoint.sh"]
