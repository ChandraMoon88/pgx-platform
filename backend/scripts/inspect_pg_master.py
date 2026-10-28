"""
Inspect master clinical reference and operational tables directly in PostgreSQL (pgx_platform).
"""
import psycopg2
from psycopg2.extras import RealDictCursor

conn = psycopg2.connect("postgresql://postgres:postgres@localhost:5432/pgx_platform")
cur = conn.cursor(cursor_factory=RealDictCursor)

tables = [
    'master_specialties', 'master_genes', 'master_alleles',
    'master_pgx_rules', 'master_diagnostic_tests', 'master_drug_interactions',
    'master_phenoconversion_rules', 'clinical_patients', 'clinical_protocol_selections',
    'clinical_lab_results', 'clinical_medication_list', 'clinical_cds_evaluations',
    'clinical_audit_logs', 'dataset_manifest', 'products', 'pgx_annotations'
]

print("=== PostgreSQL (pgx_platform) Master Tables Summary ===")
for t in tables:
    cur.execute(f'SELECT COUNT(*) as count FROM "{t}"')
    row = cur.fetchone()
    cnt = row['count']
    print(f"  {t:<30}: {cnt:>10,} rows")

conn.close()
