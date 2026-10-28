import psycopg2

conn = psycopg2.connect('postgresql://postgres:postgres@localhost:5432/pgx_platform')
cur = conn.cursor()
cur.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
tables = [r[0] for r in cur.fetchall()]
print(f"Total tables in pgx_platform: {len(tables)}")
for t in tables:
    cur.execute(f'SELECT COUNT(*) FROM "{t}"')
    cnt = cur.fetchone()[0]
    print(f"  {t}: {cnt:,} rows")
conn.close()
