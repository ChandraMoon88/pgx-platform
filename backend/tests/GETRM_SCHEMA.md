# CDC GeT-RM / 1000 Genomes Reference CSV Verification Schema

To run clinical reference sample verification in CI or locally without network access:

1. Obtain consensus diplotypes/phenotypes from the **CDC GeT-RM Pharmacogenetics Reference Material** program (or CPIC/PharmGKB GeT-RM supplemental tables) and raw sample genotypes (1000 Genomes / Coriell VCF/CSV).
2. Place a CSV at `backend/data/getrm_reference_samples.csv` (or pass `--getrm-csv` / `PGX_GETRM_CSV`).

## Required CSV Columns

| Column | Type | Description |
|---|---|---|
| `sample_id` | string | Coriell / GeT-RM specimen identifier (e.g. `NA12878`) |
| `gene` | string | PGx gene symbol (`CYP2C19`, `CYP2C9`, `VKORC1`, `CYP3A5`, `DPYD`, `TPMT`, `NUDT15`, `SLCO1B1`, `ABCG2`, `CYP4F2`, `NAT2`, `CYP2B6`) |
| `expected_diplotype` | string | Consensus GeT-RM diplotype (`*1/*2`, etc.) |
| `expected_phenotype` | string | Consensus CPIC phenotype (or `Indeterminate` if unphased/CNV-dependent) |
| `genome_build` | string | `GRCh37` or `GRCh38` |
| `source_citation` | string | Publication PMID / GeT-RM table reference |
| `genotypes_json` | JSON object | Map of `{rsid: genotype}` with phased (`A|G`) or unphased (`AG` or `0/1/2`) calls |

## SNV-Panel Scope Notes
- `CYP2D6` structural variants (`*5` deletion, `*1xN`/`*2xN` duplications, hybrids) and `UGT1A1*28` TA-repeats are outside biallelic SNP-panel scope; reference samples carrying structural variants are asserted to remain `Indeterminate` / `Incomplete Coverage` rather than miscalled Normal.
- No sample rows are fabricated in the repository; the harness automatically validates every row present when `backend/data/getrm_reference_samples.csv` is supplied.
