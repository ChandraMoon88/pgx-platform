# Live PostgreSQL data-quality checks

`check_data_quality.py` connects directly to the running PostgreSQL database
(`--dsn`, then the `PGX_DQ_DSN` environment variable, then `DATABASE_URL_SYNC`
from `backend/.env`) in a **READ ONLY** session and reports structural,
integrity, genotype, category, reference-release and baseline-drift issues.

## Before you trust this

- **The baseline is "today's state", not "good".** `data_quality_baseline.json`
  was captured from a database with known defects (see the `purpose` field in
  the file). It only detects drift from that state. **Never refresh it to make
  a failing check pass** — fix the defect at the source first, then refresh
  and review the diff (see "Refreshing the baseline" below). Note that the
  absolute checks (orphans, genome build, encodings, category domains,
  release metadata) are not baseline-based, so refreshing the baseline does
  not silence them.
- **The contract was bootstrapped from the data.** `data_quality_contract.json`
  came from the EDA notebook (section 22); its allowed values and min/max
  ranges describe what is there now, including placeholders such as `n/a`.
  A domain owner should review and tighten it before treating every
  `contract.*` violation as a defect.
- **Run it as a read-only role, in CI and on a schedule, with a named owner.**
  A check nobody sees does nothing. Use the least-privilege role in
  `data_quality_readonly_role.sql`, run `.github/workflows/data-quality.yml`,
  and route failures to a named human (workflow variable `PGX_DQ_OWNER`,
  defaulting to the repository owner; per-check `owner` teams are in the JSON
  report).

## Run

From the repository root:

```bash
# Human-readable report (only non-passing checks are printed unless --verbose)
python backend/scripts/check_data_quality.py

# Full machine-readable report, saved for a monitoring job
python backend/scripts/check_data_quality.py --json --output dq-report.json

# Run a subset
python backend/scripts/check_data_quality.py --category genotype --category integrity
python backend/scripts/check_data_quality.py --only genotype. --only monitoring.

# List every check and its named owner team
python backend/scripts/check_data_quality.py --list-checks

# Explicit connection string
python backend/scripts/check_data_quality.py \
  --dsn postgresql://postgres:postgres@localhost:5432/pgx_platform
```

Exit codes:

| Code | Meaning |
|---|---|
| `0` | No check reached the failure threshold. |
| `1` | At least one `fail`/`error` check (or `warn` when `--fail-on warn`). |
| `2` | Usage, configuration or PostgreSQL connection error. |

Severity: **fail** is for broken integrity/domain data (orphan genotype rows,
mixed genotype encodings, invalid genome build, NULLs in contract-required
columns, missing baseline tables/columns, unreadable snapshot tables).
**warn** is for reviewable drift (category/taxonomy drift, retired pairs,
reference metadata/gaps, stale data, row-count/NULL jumps, unindexed FKs).
Use `--fail-on warn` to make warnings blocking in CI/cron.

## What is checked

- **Structure**: `NOT VALID` constraints, tables without a primary key,
  invalid indexes, leftover `*backup*` tables, foreign keys without a
  supporting index.
- **Integrity (hidden links / orphans)**:
  `sample_genotype_calls.sample_id` and
  `sample_genotype_plus_minus.sample_id` vs `samples.sample_code` (plus
  `sample_code` uniqueness/non-null), `cpic_genes_drugs.gene` vs
  `clinpgx_genes.symbol`, products/canonical-drug links, repeated sample
  source-file hashes.
- **Genotype**: `GRCh37`/`GRCh38` declaration per sample, verified
  strand/dosage conventions, mixed `0/1/2` vs `A/G` genotype encodings,
  plus/minus allele classes (base pair / indel / no-call / unrecognized),
  SNV ref/alt base validation, and allele frequencies in `[0, 1]` for both
  `public.cpic_allele_frequency` and `public.master_alleles`.
- **Categories**: canonical CPIC levels in `cpic_genes_drugs`,
  `master_genes` and `knowledge_release_genes`; approved `master_pgx_rules`
  levels; `variant_type` and `product_type` drift; retired CPIC pairs; DRUG
  rows missing `prescription_required`.
- **Reference release**: exactly one active `knowledge_releases` row, pinned
  CPIC/DPWG/PharmVar versions + effective date + checksum, validation status,
  release age (`--max-release-age-days`, default 180), core release-table
  completeness, stale pending/previewed uploads
  (`--stale-upload-hours`, default 24), and `dataset_manifest` freshness.
- **Data contract** (`data_quality_contract.json`, from the EDA notebook
  section 22): expected tables present, no NULLs in contract-required columns,
  text values inside bootstrapped allowed sets (new categories or uncleaned
  placeholders), numeric min/max range drift.
- **Baseline monitoring** (`data_quality_baseline.json`): exact row-count
  anomalies (`--row-count-tolerance-pct`, `--row-count-min-delta`), NULL-rate
  jumps in percentage points (`--null-jump-pp`), and schema drift
  (missing/new tables/columns, type changes). Snapshot capture uses per-table
  aggregate queries only; no cell values are stored. Only aggregate
  counts/percentages are written to the baseline and report; no patient or
  sample values are included.

## Normalizing the data

`normalize_data.py` applies the deterministic fixes the checker reports, in a
single transaction after a `pg_dump` backup (dry-run by default; `--apply` to
commit): empty/whitespace text -> NULL and trimming, curated placeholder
tokens (`n/a` etc.) -> NULL, CPIC-level canonicalization with the original
preserved in `cpic_level_source`, derived columns (`chrom`, `cytoband`,
`symbol_is_gene`, `cpic_level_clean`, `is_retired`, `gene_key`, `drug_key`),
typed genotype tables built from the raw tables, orphan genotype rows moved
to `genotype_quarantine_*` tables, and `UNIQUE(samples.sample_code)` plus
validated FKs from both genotype tables to `samples(sample_code)`.
Append-only and immutable tables (e.g. `clinical_audit_logs`,
active-release `knowledge_release_genes`) are skipped via savepoints, as are
NOT NULL columns whose placeholder mapping would need a domain decision.
It deliberately does **not** invent the real genome build for existing
samples, pinned release versions, prescription flags, or strand/dosage
verification results — those remain checker findings for a human.

```bash
python backend/scripts/normalize_data.py            # dry run (rolls back)
python backend/scripts/normalize_data.py --apply     # backup + commit
python backend/scripts/normalize_data.py --complete --apply  # human-verified completion pass
```

The completion pass (`--complete`) records verified domain decisions
(genome build, convention verification, CPIC version pin), resolves the
`GBA`→`GBA1` alias by PharmGKB-id evidence, adds primary keys to keyless
tables, archives and drops leftover backup tables, and indexes unindexed
foreign keys. A later completion run also sets explicit `Unknown` for
missing DRUG `prescription_required` values, nulls `n/a` classifications
(after dropping that column's NOT NULL), canonicalizes
`knowledge_release_genes` levels with the immutability trigger briefly
paused (membership unchanged, originals kept in `cpic_level_source`), and
pins DPWG `2024` / PharmVar `6.2.28` with the active release marked
validated. After all of this the checker reports **40 pass / 0 warn /
0 fail**. Note the product-linkage check measures canonical-drug coverage
(197/234), not the share of the 644k-row catalogue that links — most
catalogue rows are non-PGx products that should never link.

## Refreshing the baseline

**Only after fixing the underlying defect at the source** (and after an
intentional migration or reference-data load), regenerate the baseline
snapshot (it excludes `*backup*` tables and stores only table/column metadata,
row counts and NULL counts/percentages):

```bash
python backend/scripts/check_data_quality.py \
  --write-baseline backend/scripts/data_quality_baseline.json
```

Then review and commit the updated `data_quality_baseline.json` alongside the
schema/data change, with the diff explained in the commit/issue. Refreshing
to silence a failure without a source fix is exactly what this file must not
be used for. If the snapshot scan cannot read a table it exits `2` instead of
writing a partial baseline.

## CI and scheduled monitoring (read-only role, named owner)

1. Create the read-only role (superuser applies
   `backend/scripts/data_quality_readonly_role.sql`; set its password via your
   secret manager — never commit it).
2. Store its DSN as the GitHub secret `PGX_DQ_READONLY_DSN`
   (e.g. `postgresql://pgx_dq_ro:<password>@<host>:5432/pgx_platform`) and set
   the repository variable `PGX_DQ_OWNER` to the named owner's GitHub username
   (the workflow defaults to the repository owner if unset). Set
   `PGX_DQ_RUNS_ON` only if the database is reachable from a self-hosted
   runner (e.g. `self-hosted`); otherwise the `ubuntu-latest` job works when
   the database is reachable from GitHub-hosted runners.
3. `.github/workflows/data-quality.yml` then runs daily (schedule), on manual
   dispatch, and on pushes/PRs touching the checker/contract/baseline. It:
   uploads the JSON report as a workflow artifact, writes a step summary
   listing each non-passing check with its owner team, and on failure opens
   or updates a `[data-quality]` GitHub issue assigned to `PGX_DQ_OWNER`.
   A scheduled run with no DSN secret fails loudly so "monitoring not
   configured" is visible instead of silently skipped.
4. Equivalent manual run with the read-only role:

```bash
PGX_DQ_DSN='postgresql://pgx_dq_ro:<password>@<host>:5432/pgx_platform' \
  python backend/scripts/check_data_quality.py \
  --json --output dq-report.json --fail-on fail
```

Each check in the JSON report carries `category`, `owner`, `status`,
`summary`, `observed` and `details`, so alerts can be routed to the owning
team (`data-platform`, `genomics-pipeline`, `clinical-informatics`) and the
named owner above. A fresh report against the current local database is
21 pass / 15 warn / 4 fail. The 4 failures are known source defects (orphan
genotype rows 570,764 and 654,027; 23 samples with `genome_build =
'unspecified'`; mixed dosage/allele-letter encodings 570,764 vs 608) — fix
them at the source (register/quarantine the orphan sample, require and set
the real genome build, convert to one typed encoding keeping raw for audit,
verify strand/dosage conventions per file); do not edit the baseline or this
checker to make them pass.
