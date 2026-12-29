"""Rehearse the Phase 7 upgrade in a fresh PostgreSQL 18 single-user cluster.

Run python tests/supabase/phase7Upgrade.py in a checkout containing commit
4b3797a. No sockets, credentials or existing database. Supabase-managed auth
and storage schemas are minimal stand-ins. Never run the fixtures by hand.
"""
from pathlib import Path
import os
import re
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[2]
bin_dir = Path(os.environ.get("PGBIN", "C:/Program Files/PostgreSQL/18/bin"
                               if os.name == "nt" else "/usr/lib/postgresql/18/bin"))
env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PG")}
baseline = "4b3797a5980305117194b53b2bbe8bbb5728fd2f"
last_migration = "20261229230600"
allocation = "20261103120000"
paths = sorted([*repo.glob("supabase/migrations/*.sql"), *repo.glob("admin/migrations/*.sql")],
               key=lambda path: path.name)
paths = [p for p in paths if p.name[:14] <= last_migration]


def before_upgrade(path):
    # Only the historical allocation migration changed between the two builds.
    if not path.name.startswith(allocation):
        return path.read_text("utf-8-sig")
    spec = baseline + ":" + path.relative_to(repo).as_posix()
    return subprocess.check_output(["git", "show", spec], cwd=repo).decode("utf-8-sig")


fixture = """
create role postgres;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key,bucket_id text);
alter table storage.objects enable row level security;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
"""


def sql_batch(title, items):
    sql = "set plpgsql.check_asserts = on;\n\n"
    for label, source in items:
        if label.startswith(allocation):
            # Single-user -j treats empty lines as statement terminators.
            # Quote the DDL to preserve whitespace in the historical body.
            start = source.index("create function public.apply_booking_invoice_allocation(")
            end = source.index("end $$;", start) + len("end $$;")
            quoted = source[start:end].replace("\\", "\\\\").replace("'", "''").replace("\n", "\\n")
            source = source[:start] + "do $fixture$ begin execute E'" + quoted + "'; end $fixture$;" + source[end:]
        sql += re.sub(r"\n[ \t]*\n+", "\n", source.strip()) + "\n\n"
    sql += "select 'proof completed';\n\n"
    proc = subprocess.run([bin_dir/"postgres", "--single", "-D", cluster, "-j", "postgres"],
                          env=env, input=sql.encode(), capture_output=True, timeout=120)
    out = (proc.stdout + proc.stderr).decode("utf8", "replace")
    errors = [line[:220] for line in out.splitlines()
              if re.search(r"\b(?:ERROR|FATAL|PANIC|DETAIL|HINT|CONTEXT):", line)]
    if proc.returncode or errors or "proof completed" not in out:
        raise RuntimeError(title + " failed\n" + ("\n".join(errors[:20]) if errors else out[-500:]))
    print("PASS", title, flush=True)


with tempfile.TemporaryDirectory(prefix="vve-phase7-") as temp:
    cluster = Path(temp)
    subprocess.run([bin_dir/"initdb", "-D", cluster, "-U", "quotatest", "-E", "UTF8",
                    "--locale=C", "--no-sync", "--auth=reject"], env=env, check=True, stdout=subprocess.DEVNULL)
    # The quotation migration predates a migration already present on main.
    existing = [p for p in paths if p.name[:14] < "20261213221400" or p.name.startswith("20261216120000")]
    base = [(p.name, before_upgrade(p)) for p in existing]
    upgrade = [(p.name, p.read_text("utf-8-sig")) for p in paths if p not in existing]
    if len(upgrade) != 11 or not upgrade[-1][0].startswith(last_migration):
        raise RuntimeError("Unexpected Phase 7 migration sequence")
    sql_batch("Supabase stand-ins", [("fixture", fixture)])
    sql_batch("optional allocation module absent", upgrade[-1:])
    sql_batch("baseline including both CRM migrations", base)
    sql_batch("original receipt history", [("history", """
      insert into public.receipts(customer_name,source,service_description,total_paid,payment_reference)
        values ('Synthetic fixture','standalone','Example',150,'original-reference');
    """)])
    sql_batch("ten pending migrations and receipt upgrade", upgrade)
    sql_batch("receipt upgrade safe on repeat", upgrade[-1:])
    sql_batch("role guards and history", [("qa", """
    do $test$
    declare
      role_name text;
      p regprocedure;
      staff uuid := gen_random_uuid();
    begin
      assert (select count(*)=1 and bool_and(payment_reference='original-reference') from public.receipts);
      assert (select strpos(prosrc,'payment_method,payment_reference,business_snapshot')=0
              and strpos(prosrc,'p_payment_method,inv.business_snapshot,p_admin_id)')>0
              from pg_proc where oid='public.apply_booking_invoice_allocation(uuid,text,uuid,timestamptz,integer,boolean,text,date,text,uuid)'::regprocedure);
      foreach role_name in array array['anon','authenticated'] loop
        assert not has_table_privilege(role_name,'public.booking_follow_ups','select,insert,delete,update');
        assert not has_table_privilege(role_name,'public.booking_follow_up_candidates','select');
        assert not has_table_privilege(role_name,'public.crm_quotations','select,insert,delete,update');
        foreach p in array array[
          'public.apply_booking_invoice_allocation(uuid,text,uuid,timestamptz,integer,boolean,text,date,text,uuid)'::regprocedure,
          'public.revise_crm_quotation(uuid,integer,uuid)'::regprocedure,
          'public.claim_customer_review_email(uuid,uuid,text,text,text,uuid)'::regprocedure,
          'public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb)'::regprocedure,
          'public.save_booking_follow_up(uuid,uuid,integer,timestamptz,boolean,boolean,text)'::regprocedure
        ] loop
          assert not has_function_privilege(role_name,p,'execute');
          assert has_function_privilege('service_role',p,'execute');
        end loop;
      end loop;
      assert (select count(*)=2 from storage.buckets where id in ('financial-documents','cleaning-reports-private') and not public);
      insert into auth.users values(staff);
      insert into public.admin_users(id,display_name) values(staff,'Sample');
    end $test$;
    """)])
    for test in [
        "tests/supabase/enquiryAttribution.test.sql",
        "tests/supabase/bookingMeasurementRetention.test.sql",
        "tests/supabase/publicAreaMedia.test.sql",
        "tests/supabase/publicMediaText.test.sql",
        "tests/supabase/paidReporting.test.sql",
        "admin/tests/sql/quotationInvoiceDraft.sql",
    ]:
        source = (repo/test).read_text(encoding="utf-8-sig")
        if test.startswith("admin/"):
            # Supply the full schema's staff FK and required display name.
            source = source.replace("insert into public.admin_users(id) values(staff);",
                                    "insert into auth.users values(staff); "
                                    "insert into public.admin_users(id,display_name) values(staff,'Sample');")
        sql_batch(test, [(test, source)])
