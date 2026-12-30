"""Run with Python 3 and PostgreSQL 18 in single-user mode. No ports or connection strings."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[1]
bin_dir = Path(os.environ.get("PGBIN", "C:/Program Files/PostgreSQL/18/bin" if os.name == "nt" else "/usr/lib/postgresql/18/bin"))

def migration(prefix):
    path, = (repo / "supabase/migrations").glob(prefix + "*.sql")
    return path.read_text(encoding="utf-8-sig")

fixture = """
create role service_role bypassrls;
create role anon;
create role authenticated;
create table public.contact_enquiries(id uuid primary key, attribution jsonb, created_at timestamptz, booking_id uuid);
create table public.bookings(
  id uuid primary key, quote_config jsonb default '{}', request_key uuid, status text, payment_status text, deposit_amount numeric,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  gclid text, last_source text, first_source text, landing_page text, utm_source text, utm_campaign text, utm_medium text, utm_content text);
"""
parts = [fixture, migration("2026090810").split("create or replace function")[0]]
parts.extend(migration(t) for t in ["2026091712", "2026092412", "2026100412", "2026101212",
    "2026110318", "2026121312", "2026121612", "20261223164000", "20261223195717", "20261223195933", "20261223200325"])
parts.append((repo / "tests/supabase/paidReporting.test.sql").read_text(encoding="utf-8-sig"))
# PostgreSQL --single receives one statement per line, including the procedural bodies.
def single_line(sql):
    sql = re.sub(r"--[^\n]*", "", sql)
    return " ".join(re.sub(r"(?im)^(begin|commit|rollback);\s*", "", sql).split())

statement = "begin; " + " ".join(map(single_line, parts)) + " select 'proof passed'; rollback;\n"
with tempfile.TemporaryDirectory(prefix="vve-reporting-") as db:
    subprocess.run([bin_dir / "initdb", "-D", db, "-U", "synthetic", "-A", "reject",
                    "--no-locale", "-E", "UTF8", "--no-sync"], check=True, stdout=subprocess.DEVNULL)
    result = subprocess.run([bin_dir / "postgres", "--single", "-D", db, "postgres"],
                            input=statement.encode(), capture_output=True)
    log = (result.stdout + result.stderr).decode(errors="replace")
    proof = {s: [int(a), int(g), int(d)] for s, a, g, d in
             re.findall(r"PROOF\|([a-z_]+)\|(\d+)\|(\d+)\|(\d+)", log)}
    if result.returncode or "ERROR:" in log or "proof passed" not in log or len(proof) != 19:
        raise RuntimeError("\n".join(line[:250] for line in log.splitlines()
                                     if "STATEMENT:" not in line)[-1800:])
    print(json.dumps(proof))
