# Pharma Intelligence — Unified Backend

One FastAPI + PostgreSQL + Redis server that replaces three separate
prototype processes from the old codebase. Production-ready for cloud
deployment with multiple concurrent users.

---

## Architecture

```
Internet
    │
    ▼
Nginx  (port 80/443)
  │  — gzip compression
  │  — SSL termination
  │  — first-pass rate limiting
    │
    ▼
Gunicorn  (port 8000, internal only)
  │  — (2 × CPU cores + 1) async workers
  │  — each worker = full Uvicorn event loop
    │
    ├──────────────────────┐
    ▼                      ▼
PostgreSQL              Redis
  products table          Gemini response cache (24h)
  pgx_annotations         Search/category cache (5min–1h)
                          Rate limit counters (per IP)
```

---

## What replaced what

| Old file | Old port | New location |
|---|---|---|
| `backend/server.py` (Flask) | 5050 | `app/routers/catalog.py` |
| `backend_pharma/app.py` (Flask) | 5001 | `app/routers/pharma.py` |
| `backend/app.py` Streamlit MediScript AI | Streamlit UI | `app/routers/prescription.py` |

**Frontend change needed:** point all API calls at one URL
(`http://your-server`) instead of two ports. All endpoint paths are
identical to what they were.

---

## Quick Start (local development)

### 1. Prerequisites
- Python 3.12+
- PostgreSQL 14+
- Redis 6+ _(optional — app runs without it, just slower)_

### 2. Install
```bash
cd unified_backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Configure
```bash
cp .env.example .env
# Edit .env — set DATABASE_URL, GEMINI_API_KEY at minimum
```

### 4. Set up DB + load data
```bash
python -m etl.init_db          # create schema (safe to re-run)
python -m scripts.seed_postgres_clinical # seed master reference and clinical datasets
python -m scripts.validate     # verify data quality
```

### 5. Run
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload \
  --reload-dir app --reload-exclude "*.pyc" --reload-exclude "__pycache__"
# → http://localhost:8000/docs
```

---

## Production Deployment (Cloud Server)

### Option A — Docker Compose (recommended)

```bash
# 1. Copy files to your server
scp -r unified_backend/ user@your-server:/app/

# 2. SSH in and configure
ssh user@your-server
cd /app/unified_backend
cp .env.example .env
nano .env   # set POSTGRES_PASSWORD, GEMINI_API_KEY, ALLOWED_ORIGINS

# 3. Run ETL to load data (first time only)
DATA_DIR=/path/to/your/data \
  docker compose -f docker-compose.prod.yml --profile etl run --rm etl

# 4. Start everything
docker compose -f docker-compose.prod.yml up -d --build

# 5. Check it's working
curl http://your-server/api/health
```

### Option B — Manual (existing VM without Docker)

```bash
# Install Redis
sudo apt install redis-server -y
sudo systemctl enable --now redis

# Install Nginx
sudo apt install nginx -y
sudo cp nginx/nginx.conf /etc/nginx/conf.d/pharma.conf
sudo systemctl reload nginx

# Run with Gunicorn
source .venv/bin/activate
gunicorn app.main:app -c gunicorn.conf.py
```

---

## Scaling

### Vertical (bigger server)
Gunicorn auto-detects cores — just restart and it uses all of them.
```bash
# On a 4-core VM → 9 workers (auto)
# On an 8-core VM → 17 workers (auto)
gunicorn app.main:app -c gunicorn.conf.py
```

### Horizontal (multiple servers)
```bash
# Scale API containers (Docker Compose)
docker compose -f docker-compose.prod.yml up -d --scale api=4

# All containers share the same Postgres + Redis
# Nginx round-robins across them automatically
```

### Capacity reference

| Setup | Concurrent Users | Notes |
|---|---|---|
| 1 worker, no Redis | ~10 | Dev only |
| 4-core VM + Redis | ~200–500 | Small production |
| 8-core VM + Redis | ~500–1000 | Medium production |
| 4× 4-core VMs + Redis | ~2000+ | Large scale |

_These are estimates for mixed catalog/AI traffic. Pure catalog (no Gemini)
is much higher. Gemini Vision (prescriptions) is the bottleneck._

---

## API Endpoints

### Health
| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | `{status, database, gemini_configured}` |

### Catalog
| Method | Path | Description |
|---|---|---|
| GET | `/api/categories` | Category hierarchy (cached 1h) |
| GET | `/api/search?q=` | Typeahead suggestions (cached 5min) |
| GET | `/api/products` | Filtered paginated list |
| GET | `/api/products/meta` | Same + pagination metadata |
| GET | `/api/products/{id}` | Single product (cached 10min) |

**`/api/products` query params:**
`q`, `alpha`, `category`, `product_type` (DRUG/OTC), `page`, `page_size` (max 200)

### Pharma AI
| Method | Path | Body | Cache |
|---|---|---|---|
| GET | `/api/autocomplete?q=` | — | 5 min |
| POST | `/api/analyze-interactions` | `{chronic:[...], current:[...]}` | 24h |
| POST | `/api/analyze-food` | `{food:[...], drugs:[...]}` | 24h |
| POST | `/api/search-symptoms` | `{symptoms:[...]}` | 24h |
| POST | `/api/dietary-suggestions` | `{drugs:[...]}` | 24h |

All AI endpoints return: `{insight: "<HTML>", drug_details: [...], pgx: [...]}`

### Prescription OCR
| Method | Path | Body |
|---|---|---|
| POST | `/api/prescription/analyze` | `multipart/form-data`, field `file` (JPG/PNG/WEBP ≤15MB) |

Returns: `{Patient, Prescription:[...], Doctor, DateOfIssue, Diagnosis, medicine_names:[...]}`

### PGx Report (pharmacogenomics star-allele report)
| Method | Path | Body |
|---|---|---|
| POST | `/api/pgx/analyze` | `multipart/form-data`, field `file` (.txt/.csv/.tsv ≤50MB) |
| GET | `/api/pgx/reference` | — (built-in gene/SNP/drug panel, for an info panel) |

`/api/pgx/analyze` auto-detects which of the 3 supported raw-genotype
formats was uploaded (23andMe-style TXT, numeric-coded CSV, or Plus/Minus
allele CSV — see `app/services/pgx_parser_service.py`), calls star-allele
diplotypes for 11 pharmacogenes against the built-in panel in
`app/services/pgx_reference_data.py`, assigns CPIC-style metabolizer
phenotypes, and returns a full report:
- per-gene diplotype/phenotype/activity score, with the full list of star
  alleles screened for (`tested_alleles`) so a clean result reads as
  "screened, none found" rather than an unqualified guarantee
- a CPIC/DPWG-style summary recommendation grid (Evidence Level ×
  Lack of Efficacy/Safety/Increased/Reduced Dose)
- a comprehensive `full_recommendation_table` — every one of the 79 drugs
  in the panel, one row each, grouped Specialty → Class → Medicine, in the
  same shape as a full clinical PGx panel report (see
  `DRUG_TAXONOMY`/`build_full_recommendation_table` in
  `pgx_reference_data.py`/`pgx_engine_service.py`)
- phenoconversion alerts (current medications that inhibit/induce a
  covered enzyme) and a pediatric-age notice where relevant
- any supplementary hits from the existing `pgx_annotations` literature
  table for the variants detected

Stateless — nothing from the upload is persisted. **Panel scope**: covers
CYP2C19, CYP2D6, CYP2C9, VKORC1, CYP3A5, DPYD, TPMT, UGT1A1, SLCO1B1,
NAT2, and CYP2B6 only. Drugs whose PGx relevance depends on a gene outside
this panel (HLA-B hypersensitivity, G6PD, CYP3A4, CYP1A2, ABCB1, etc.) are
intentionally not included — the tool never asserts a genetic result it
hasn't actually computed. See `pgx_reference_data.py`'s module docstring
for the full scoring methodology and its documented limitations.

---

## Rate Limits (per IP per minute)

| Endpoint group | Limit | Who enforces |
|---|---|---|
| Catalog (search/products/categories) | 120 req/min | Nginx + Redis |
| AI (interactions/food/symptoms) | 20 req/min | Nginx + Redis |
| Prescription OCR | 10 req/min | Nginx + Redis |
| PGx analyze/reference | 15 req/min | Nginx + Redis |

Limits are configurable in `.env`. Redis failing = limits temporarily
disabled (fail-open), app stays running.

Response headers on every request:
```
X-RateLimit-Limit: 120
X-RateLimit-Remaining: 118
X-RateLimit-Reset: 1719827460
X-Process-Time: 0.0234s
```

---

## Caching Behaviour

| What | TTL | Key |
|---|---|---|
| Category hierarchy | 1 hour | `pharma:categories` |
| Search suggestions | 5 min | hash of query string |
| Product detail | 10 min | `pharma:product:{id}` |
| AI insights (Gemini) | 24 hours | hash of sorted drug/symptom list |
| Autocomplete | 5 min | hash of query string |

**Gemini API calls** are the most expensive (cost + latency). The 24h
cache means 1000 users asking about "Metformin + Amlodipine" = 1 Gemini
call per day, not 1000. Cache is Redis-backed; if Redis is down, every
request calls Gemini directly (graceful degradation).

---

## Project Structure

```
unified_backend/
├── app/
│   ├── main.py              ← FastAPI app, middleware, lifespan events
│   ├── config.py            ← All config via .env (no hardcoded values)
│   ├── database.py          ← Async SQLAlchemy engine + session
│   ├── models.py            ← ORM models (Product, PgxAnnotation)
│   ├── schemas.py           ← Pydantic request/response shapes
│   ├── cache.py             ← Redis cache with no-op fallback
│   ├── middleware/
│   │   └── rate_limit.py    ← Per-IP sliding window rate limiter
│   ├── routers/
│   │   ├── catalog.py       ← /api/categories /api/search /api/products
│   │   ├── pharma.py        ← /api/autocomplete /api/analyze-* etc.
│   │   ├── pgx.py           ← /api/pgx/analyze /api/pgx/reference
│   │   └── prescription.py  ← /api/prescription/analyze
│   └── services/
│       ├── drug_lookup_service.py    ← All Postgres queries
│       ├── gemini_service.py         ← Gemini text + vision
│       ├── pgx_reference_data.py     ← Built-in SNP/star-allele/guideline panel
│       ├── pgx_parser_service.py     ← 3-format raw genotype file parser
│       └── pgx_engine_service.py     ← Diplotype/phenotype/summary-grid engine
├── etl/
│   ├── init_db.sql          ← Schema DDL + pg_trgm + indexes
│   ├── init_db.py           ← Applies schema
│   └── load_raw_sources.py  ← XLSX/CSV → Postgres (monthly refresh)
├── scripts/
│   └── validate.py          ← Post-load data quality report
├── nginx/
│   └── nginx.conf           ← Reverse proxy + rate limiting + gzip
├── gunicorn.conf.py         ← Multi-worker process manager config
├── Dockerfile               ← Multi-stage production image
├── docker-compose.yml       ← Local dev stack
├── docker-compose.prod.yml  ← Production stack (Nginx + Redis + scaling)
├── requirements.txt
├── .env.example
└── .gitignore
```

---

## Monthly Data Refresh

When new raw data arrives (fresh XLSX / CSV drops from vendors):

```bash
# Rebuild/update products and annotations directly in PostgreSQL from raw XLSX/CSV
python -m etl.load_raw_sources --data-dir /path/to/raw/data
python -m scripts.validate

# After refresh, clear the Redis cache so stale data isn't served
redis-cli KEYS "pharma:*" | xargs redis-cli DEL
```

---

## Security Checklist (before going live)

- [ ] Set `POSTGRES_PASSWORD` to a strong random string
- [ ] Set `ALLOWED_ORIGINS` to your frontend's actual domain (not `*`)
- [ ] Set `ENVIRONMENT=production` (disables `/docs` and `/redoc`)
- [ ] Rotate ALL Gemini API keys from the old zip
- [ ] Add SSL certificates to Nginx (Let's Encrypt / Certbot is free)
- [ ] Create a dedicated Postgres user with only the permissions it needs:
      ```sql
      CREATE USER pharma_app WITH PASSWORD 'strong-password';
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pharma_app;
      ```
- [ ] Set firewall rules: only ports 80 and 443 open to the internet.
      Postgres (5432) and Redis (6379) must never be internet-facing.

---

## Common Issues

**Gunicorn workers crash on startup**
→ Check `DATABASE_URL` in `.env`. Most common cause is wrong password or
hostname. Run `python -m etl.init_db` to test the connection.

**Gemini calls failing**
→ Check `GEMINI_API_KEY` in `.env`. Rotate your key at
https://aistudio.google.com/app/apikey — the old ones from the zip are compromised.

**Rate limit 429 errors in dev**
→ Lower limits aren't active without Redis. If you're hitting 429s locally,
Redis is running and the limits are working as expected. Increase
`RATE_LIMIT_*` values in `.env` for dev.

**Redis connection errors in logs**
→ These are warnings, not errors — the app runs fine without Redis. Start
Redis if you want caching (`sudo systemctl start redis`).

**ETL migration slow**
→ Normal for large databases. `pharma.db` (~3.4GB, containing all tables) takes 5–15 minutes. Progress prints every batch.
