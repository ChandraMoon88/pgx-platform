"""
Seeder script to populate PostgreSQL (pgx_platform) with all master reference tables,
clinical workflow entities, phenoconversion rules, and CPIC star alleles.
Pure PostgreSQL — No SQLite.
"""
from __future__ import annotations

import json
from pathlib import Path
import psycopg2
from psycopg2.extras import execute_values

import sys
sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings

FIXTURES_PATH = Path(__file__).resolve().parent.parent / "app" / "db" / "fixtures" / "clinical_fixtures.json"


def seed_all():
    settings = get_settings()
    # Normalize asyncpg URL to standard psycopg2 URL if needed
    dsn = settings.DATABASE_URL_SYNC or str(settings.DATABASE_URL).replace("+asyncpg", "")

    pg_conn = psycopg2.connect(dsn)
    pg_conn.autocommit = True
    pg_cur = pg_conn.cursor()

    print(f"Connected to PostgreSQL ({dsn.split('@')[-1]}).")

    if not FIXTURES_PATH.exists():
        raise FileNotFoundError(f"Clinical fixtures not found at {FIXTURES_PATH}")

    with open(FIXTURES_PATH, "r", encoding="utf-8") as f:
        fixtures = json.load(f)

    # 1. Master Specialties
    specs = fixtures.get("master_specialties", [])
    print(f"Seeding master_specialties ({len(specs)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_specialties RESTART IDENTITY CASCADE;")
    for s in specs:
        pg_cur.execute(
            """
            INSERT INTO master_specialties (id, name, description, icon, sort_order)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;
            """,
            (s['id'], s['name'], s['description'], s.get('icon'), s.get('sort_order', 1))
        )

    # 2. Master Genes
    genes = fixtures.get("master_genes", [])
    print(f"Seeding master_genes ({len(genes)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_genes RESTART IDENTITY CASCADE;")
    for g in genes:
        pg_cur.execute(
            """
            INSERT INTO master_genes (symbol, full_name, chromosome, cpic_level, function, pharmacogene_class)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (symbol) DO UPDATE SET full_name = EXCLUDED.full_name;
            """,
            (g['symbol'], g['full_name'], g.get('chromosome'), g.get('cpic_level'), g.get('function'), g.get('pharmacogene_class'))
        )

    # 3. Master Alleles
    alleles = fixtures.get("master_alleles", [])
    print(f"Seeding master_alleles ({len(alleles)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_alleles RESTART IDENTITY CASCADE;")
    for a in alleles:
        pg_cur.execute(
            """
            INSERT INTO master_alleles (gene_symbol, allele_name, rsid, hgvs, function_status, activity_score,
                                        frequency_global, frequency_african, frequency_asian, frequency_european, frequency_hispanic)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                a['gene_symbol'], a['allele_name'], a.get('rsid'), a.get('hgvs'),
                a.get('function_status'), a.get('activity_score'),
                a.get('frequency_global'), a.get('frequency_african'),
                a.get('frequency_asian'), a.get('frequency_european'), a.get('frequency_hispanic')
            )
        )

    # 4. Master Phenoconversion Rules
    rules = fixtures.get("master_phenoconversion_rules", [])
    print(f"Seeding master_phenoconversion_rules ({len(rules)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_phenoconversion_rules RESTART IDENTITY CASCADE;")
    for pr in rules:
        pg_cur.execute(
            """
            INSERT INTO master_phenoconversion_rules (perpetrator_drug, target_enzyme, effect, phenotype_shift,
                                                     activity_score_adjustment, clinical_note, source)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                pr['perpetrator_drug'], pr['target_enzyme'], pr['effect'], pr.get('phenotype_shift'),
                pr.get('activity_score_adjustment'), pr.get('clinical_note'), pr.get('source')
            )
        )

    # 5. Master Diagnostic Tests
    tests = fixtures.get("master_diagnostic_tests", [])
    print(f"Seeding master_diagnostic_tests ({len(tests)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_diagnostic_tests RESTART IDENTITY CASCADE;")
    for t in tests:
        ref_l = float(t['reference_low']) if t.get('reference_low') not in (None, '', 'None') else None
        ref_h = float(t['reference_high']) if t.get('reference_high') not in (None, '', 'None') else None
        pg_cur.execute(
            """
            INSERT INTO master_diagnostic_tests (id, name, specialty_id, category, unit, loinc_code, reference_low, reference_high, description)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, loinc_code = EXCLUDED.loinc_code;
            """,
            (t['id'], t['name'], t['specialty_id'], t.get('category'), t.get('unit'), t.get('loinc_code'), ref_l, ref_h, t.get('description'))
        )

    # 6. Master PGx Rules
    pgx_rules = fixtures.get("master_pgx_rules", [])
    print(f"Seeding master_pgx_rules ({len(pgx_rules)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_pgx_rules RESTART IDENTITY CASCADE;")
    for r in pgx_rules:
        pg_cur.execute(
            """
            INSERT INTO master_pgx_rules (rule_class, gene_symbol, allele_or_phenotype, drug_name, severity, action, rationale, source, fda_label)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                r.get('rule_class', 'Class_A'), r['gene_symbol'], r.get('allele_or_phenotype'),
                r['drug_name'], r.get('severity', 'CONTRAINDICATED'), r.get('action'),
                r.get('rationale'), r.get('source'), r.get('fda_label', True)
            )
        )

    # 7. Master Drug Interactions
    ddis = fixtures.get("master_drug_interactions", [])
    print(f"Seeding master_drug_interactions ({len(ddis)} rows)...")
    pg_cur.execute("TRUNCATE TABLE master_drug_interactions RESTART IDENTITY CASCADE;")
    for d in ddis:
        pg_cur.execute(
            """
            INSERT INTO master_drug_interactions (drug_a, drug_b, severity, mechanism, clinical_effect, recommendation, source)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (d['drug_a'], d['drug_b'], d['severity'], d.get('mechanism'), d.get('clinical_effect'), d.get('recommendation'), d.get('source'))
        )

    # 8. Clinical Patients
    patients = fixtures.get("clinical_patients", [])
    print(f"Seeding clinical_patients ({len(patients)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_patients RESTART IDENTITY CASCADE;")
    for p in patients:
        pg_cur.execute(
            """
            INSERT INTO clinical_patients (
                id, mrn, name, age, gender, date_of_birth, phone, email,
                attending_physician, specialty_id, primary_diagnosis, indication,
                current_drug, current_dose, frequency, duration, adherence,
                allergies, weight_kg, height_cm, bmi, bmi_category, bsa,
                bp_systolic, bp_diastolic, heart_rate,
                gene, variant, genotype, phenotype, clinical_implication, clinical_notes,
                urgency_tier, status
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s, %s, %s,
                %s, %s
            )
            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, specialty_id = EXCLUDED.specialty_id;
            """,
            (
                p['id'], p.get('mrn'), p['name'], p.get('age'), p.get('gender'), p.get('date_of_birth'), p.get('phone'), p.get('email'),
                p.get('attending_physician'), p.get('specialty_id'), p.get('primary_diagnosis'), p.get('indication'),
                p.get('current_drug'), p.get('current_dose'), p.get('frequency'), p.get('duration'), p.get('adherence'),
                p.get('allergies'), p.get('weight_kg'), p.get('height_cm'), p.get('bmi'), p.get('bmi_category'), p.get('bsa'),
                p.get('bp_systolic'), p.get('bp_diastolic'), p.get('heart_rate'),
                p.get('gene'), p.get('variant'), p.get('genotype'), p.get('phenotype'), p.get('clinical_implication'), p.get('clinical_notes'),
                p.get('urgency_tier', 'Routine'), p.get('status', 'Active')
            )
        )

    # 9. Clinical Protocol Selections
    protos = fixtures.get("clinical_protocol_selections", [])
    print(f"Seeding clinical_protocol_selections ({len(protos)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_protocol_selections RESTART IDENTITY CASCADE;")
    for pr in protos:
        pg_cur.execute(
            """
            INSERT INTO clinical_protocol_selections (patient_id, specialty_id, selected_test_ids)
            VALUES (%s, %s, %s)
            ON CONFLICT (patient_id) DO UPDATE SET selected_test_ids = EXCLUDED.selected_test_ids;
            """,
            (pr['patient_id'], pr['specialty_id'], json.dumps(pr['selected_test_ids']) if isinstance(pr['selected_test_ids'], (list, dict)) else pr['selected_test_ids'])
        )

    # 10. Clinical Lab Results
    labs = fixtures.get("clinical_lab_results", [])
    print(f"Seeding clinical_lab_results ({len(labs)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_lab_results RESTART IDENTITY CASCADE;")
    for l in labs:
        pg_cur.execute(
            """
            INSERT INTO clinical_lab_results (patient_id, test_id, test_name, specialty_id, value, unit, flag, baseline, target, hours_since_dose, test_date, loinc, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                l['patient_id'], l['test_id'], l['test_name'], l.get('specialty_id'),
                l.get('value'), l.get('unit'), l.get('flag'), l.get('baseline'),
                l.get('target'), l.get('hours_since_dose'), l.get('test_date'),
                l.get('loinc'), l.get('notes')
            )
        )

    # 11. Clinical Medication List
    meds = fixtures.get("clinical_medication_list", [])
    print(f"Seeding clinical_medication_list ({len(meds)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_medication_list RESTART IDENTITY CASCADE;")
    for m in meds:
        pg_cur.execute(
            """
            INSERT INTO clinical_medication_list (patient_id, drug_name, dose, frequency, route, indication, prescriber, start_date, is_active, is_otc, is_supplement, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                m['patient_id'], m['drug_name'], m.get('dose'), m.get('frequency'),
                m.get('route'), m.get('indication'), m.get('prescriber'),
                m.get('start_date'), m.get('is_active', True), m.get('is_otc', False),
                m.get('is_supplement', False), m.get('notes')
            )
        )

    # 12. Clinical CDS Evaluations
    evals = fixtures.get("clinical_cds_evaluations", [])
    print(f"Seeding clinical_cds_evaluations ({len(evals)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_cds_evaluations RESTART IDENTITY CASCADE;")
    for ev in evals:
        cf = ev.get('contributing_factors', [])
        ra = ev.get('ranked_alternatives', [])
        pg_cur.execute(
            """
            INSERT INTO clinical_cds_evaluations (patient_id, specialty_id, primary_reason, current_drug_status, current_drug_action, current_drug_rationale, contributing_factors, ranked_alternatives, evidence_level, physician_decision, physician_notes, prescriber_name)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                ev['patient_id'], ev.get('specialty_id'), ev.get('primary_reason'),
                ev.get('current_drug_status'), ev.get('current_drug_action'),
                ev.get('current_drug_rationale'),
                json.dumps(cf) if isinstance(cf, (list, dict)) else cf,
                json.dumps(ra) if isinstance(ra, (list, dict)) else ra,
                ev.get('evidence_level'), ev.get('physician_decision'),
                ev.get('physician_notes'), ev.get('prescriber_name')
            )
        )

    # 13. Clinical Audit Logs
    logs = fixtures.get("clinical_audit_logs", [])
    print(f"Seeding clinical_audit_logs ({len(logs)} rows)...")
    pg_cur.execute("TRUNCATE TABLE clinical_audit_logs RESTART IDENTITY CASCADE;")
    for l in logs:
        pg_cur.execute(
            """
            INSERT INTO clinical_audit_logs (patient_id, action, details, user_identity, ip_address, timestamp)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (l['patient_id'], l['action'], l.get('details'), l.get('user_identity', 'system_cds_engine'), l.get('ip_address', '127.0.0.1'), l['timestamp'])
        )

    # 14. Dataset Manifest
    manifest = fixtures.get("dataset_manifest", [])
    print(f"Seeding dataset_manifest ({len(manifest)} rows)...")
    pg_cur.execute("TRUNCATE TABLE dataset_manifest RESTART IDENTITY CASCADE;")
    for mf in manifest:
        pg_cur.execute(
            """
            INSERT INTO dataset_manifest (dataset_name, source_file, source_format, row_count, description)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (dataset_name) DO UPDATE SET row_count = EXCLUDED.row_count;
            """,
            (mf['dataset_name'], mf.get('source_file'), "PostgreSQL / Unified", mf.get('row_count', 0), mf.get('description'))
        )

    pg_conn.close()
    print("All master tables, clinical tables, and guidelines seeded into PostgreSQL successfully!")


if __name__ == "__main__":
    seed_all()
