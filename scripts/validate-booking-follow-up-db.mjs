// Disposable PostgreSQL lifecycle proof. No application env, credentials or cloud.
// Usage: node scripts/validate-booking-follow-up-db.mjs --run
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';

if (!process.argv.includes('--run')) { console.log('Skipped: pass --run to use a fresh localhost-only PostgreSQL cluster.'); process.exit(0); }
const repo = fileURLToPath(new URL('../', import.meta.url));
const bin = 'C:/Program Files/PostgreSQL/18/bin';
const out = resolve(repo, 'admin/output/booking-follow-up-' + Date.now());
const data = join(out, 'pgdata');
const port = '55698';
const user = 'vve_follow_up_synthetic';
const password = randomUUID();
const passwordFile = join(out, 'setup-' + randomUUID());
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^PG/i.test(k)));
await mkdir(out, { recursive: true });
async function run(name, args, input) {
  return new Promise((yes, no) => {
    const child = spawn(join(bin, name + '.exe'), args, { env: name === 'psql' ? { ...env, PGPASSWORD: password } : env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); no(new Error(name + ' timed out')); }, 60000);
    child.stdout.on('data', c => { stdout += c; }); child.stderr.on('data', c => { stderr += c; });
    child.on('error', e => { clearTimeout(timer); no(e); });
    // On Windows the server inherits pg_ctl's pipe handles, so its `close`
    // event waits for PostgreSQL shutdown. pg_ctl's own exit is the start proof.
    child.on(name === 'pg_ctl' ? 'exit' : 'close', code => { clearTimeout(timer); code === 0 ? yes(stdout.trim()) : no(new Error(stderr.trim() || stdout.trim())); });
    child.stdin.end(input);
  });
}
const sql = text => run('psql', ['-X', '-q', '-t', '-A', '-h', '127.0.0.1', '-p', port, '-U', user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', '-'], text);
const lit = value => "'" + String(value).replaceAll("'", "''") + "'";
const json = async text => JSON.parse(await sql(text));
const checks = [];
const admin = '11111111-1111-4111-8111-111111111111';
async function check(name, fn) { await fn(); checks.push(name); console.log('PASS ' + name); }
let started = false;
try {
  await writeFile(passwordFile, password + '\n', { flag: 'wx', mode: 0o600 });
  try {
    await run('initdb', ['-D', data, '-U', user, '-A', 'scram-sha-256', '--pwfile=' + passwordFile, '--no-locale', '--encoding=UTF8']);
  } finally {
    await unlink(passwordFile);
  }
  await run('pg_ctl', ['-D', data, '-l', join(out, 'postgres.log'), '-o', '-h 127.0.0.1 -p ' + port, '-w', 'start']);
  started = true;
  assert.equal(resolve(await sql("select current_setting('data_directory')")).toLowerCase(), resolve(data).toLowerCase());
  await sql('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE TABLE public.admin_users(id uuid PRIMARY KEY); INSERT INTO admin_users VALUES (' + lit(admin) + ');');
  await sql(`
    create table bookings (
      id uuid primary key, booking_ref text, created_at timestamptz default now() - interval '10 days',
      service_date date, status text default 'new', payment_status text default 'pending_payment',
      deposit_amount numeric default 0, first_source text, request_key uuid, quote_config jsonb,
      measurement_is_test boolean default false, full_name text, notes text
    );
    create table booking_journeys (booking_id uuid primary key, state text);
    create table booking_journey_events (booking_id uuid, event_type text, details jsonb);
    create table booking_journey_payments (booking_id uuid, external_id text, kind text, currency text, amount_pence int);
    grant select on all tables in schema public to service_role;
  `);
  await sql(await readFile(resolve(repo, 'supabase/migrations/20261223195314_booking_follow_up.sql'), 'utf8'));
  const [paid, held, phone, closed, unmarked, ignored, sandbox, labelled, late] = Array.from({ length: 9 }, () => lit(randomUUID()));
  await sql(`
    insert into bookings(id, booking_ref, measurement_is_test, full_name) values
      (${paid}, 'SAMPLE', false, null), (${held}, null, false, null), (${phone}, null, false, null),
      (${closed}, null, false, null), (${unmarked}, 'E81AA210926', false, null),
      (${ignored}, null, true, null), (${sandbox}, null, false, null),
      (${labelled}, null, false, 'VVE TEST ONLY DO NOT ATTEND'), (${late}, null, false, null);
    insert into booking_journeys values
      (${paid}, 'confirmed'), (${held}, 'expired'), (${phone}, 'completed'),
      (${closed}, 'cancelled'), (${late}, 'payment_review');
    insert into booking_journey_events values
      (${paid}, 'agreement_sent', '{}'), (${paid}, 'agreement_sent', '{}'),
      (${phone}, 'agreement_sent', '{}'), (${held}, 'agreement_sent', '{}'),
      (${paid}, 'stripe_payment_received', '{"changes":{"state":"confirmed","paid_pence":3000},"booking_changes":{"payment_status":"paid"}}'),
      (${late}, 'bank_deposit_received', '{"changes":{"state":"payment_review","paid_pence":3000},"booking_changes":{"payment_status":"paid"}}');
    insert into booking_journey_payments values
      (${paid}, 'sample-only', 'deposit', 'gbp', 3000), (${sandbox}, 'cs_test_sample', 'deposit', 'gbp', 3000),
      (${phone}, 'balance', 'balance', 'gbp', 3000), (${late}, 'late', 'manual_deposit', 'gbp', 3000);
  `);
  const save = (id, revision = 0, accepted = false, lost = false, reason = 'null', reply = 'null', by = admin) =>
    sql(`set role service_role; select public.save_booking_follow_up(${id},${lit(by)},${revision},${reply},${accepted},${lost},${reason});`);
  const weeks = () => json('set role service_role; select json_agg(t) from public.weekly_booking_follow_up() t;');
  await check('Only service role has table, view and RPC access', async () => {
    assert.equal(await sql("select relrowsecurity from pg_class where relname='booking_follow_ups'"), 't');
    for (const role of ['anon', 'authenticated']) {
      for (const target of ['booking_follow_ups', 'booking_follow_up_candidates', 'weekly_booking_follow_up()',
        'save_booking_follow_up(null,null,0,null,false,false,null)']) {
        await assert.rejects(() => sql('set role ' + role + '; select * from ' + target), /permission denied/);
      }
    }
    await assert.rejects(() => save(held, 0, false, false, 'null', 'null', randomUUID()), /insufficient_privilege|insufficient privilege/i);
  });
  await check('Tests excluded from reads and writes, no auto-created follow-ups', async () => {
    assert.equal(await sql('set role service_role; select count(*) from booking_follow_up_candidates'), '5');
    for (const id of [unmarked, ignored, sandbox, labelled]) await assert.rejects(() => save(id), /no rows/);
    assert.equal(await sql('select count(*) from booking_follow_ups'), '0');
  });
  await check('Reply time, current status and optional loss reason are enforced', async () => {
    for (const invalid of ["now()+interval '1 day'", "now()-interval '11 days'"]) {
      await assert.rejects(() => save(held, 0, false, false, 'null', invalid));
    }
    await assert.rejects(() => save(paid, 0, false, true));
    await assert.rejects(() => save(held, 0, false, false, "'price'"));
    await assert.rejects(() => save(held, 0, false, true, "'contact details'"));
    assert.equal(await save(closed, 0, true, true), '1');
    assert.equal(await save(closed, 1, true, true, "'price'"), '2');
    assert.equal(await save(phone, 0, true), '1');
  });
  await check('Concurrent first writes and stale edits do not overwrite a reply', async () => {
    const reply = () => save(held, 0, false, false, 'null', 'now()');
    const concurrent = await Promise.allSettled([reply(), reply()]);
    assert.equal(concurrent.filter(r => r.status === 'fulfilled').length, 1);
    await assert.rejects(() => save(held, 0), /follow_up_changed/);
    assert.equal(await sql('select count(first_reply_at) from booking_follow_ups'), '1');
  });
  await check('Eight London weeks, distinct stages and unknown outcomes', async () => {
    const rows = await weeks();
    assert.equal(rows.length, 8);
    const nonempty = rows.filter(row => row.saved > 0);
    assert.equal(nonempty.length, 1);
    const { week_start, ...counts } = nonempty[0];
    assert.equal(new Date(week_start).getUTCDay(), 1);
    assert.deepEqual(counts, { saved: 5, offered: 3, accepted: 2, paid: 1, replied: 1, confirmed: 2, lost: 1, unknown: 2 });
    assert.equal(await sql("select count(*) from bookings where status <> 'new' or payment_status <> 'pending_payment'"), '0');
    assert.equal(await sql('select count(*) from booking_journey_events'), '6');
    assert.equal(await sql('select count(*) from booking_journey_payments'), '4');
  });
  console.log(checks.length + ' checks passed. Synthetic loopback PostgreSQL only.');
} finally {
  if (started) await run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
}
