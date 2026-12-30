import { useEffect, useState, type FormEvent } from 'react';
import { authFetch } from '../lib/authFetch';
import { formatUkDate, londonNow } from '../lib/scheduleTime';

const reasons = {
  price: 'Price',
  availability: 'No suitable time',
  alternative: 'Chose another service',
  plans_changed: 'Plans changed',
  other: 'Other reason given',
};

type RecordData = {
  firstReplyAt: string | null;
  accepted: boolean;
  lost: boolean;
  reason: keyof typeof reasons | null;
  revision: number;
};

type Week = {
  weekStart: string;
  saved: number;
  offered: number;
  accepted: number;
  paid: number;
  replied: number;
  confirmed: number;
  lost: number;
  unknown: number;
};

const field = 'mt-1 block min-h-11 min-w-0 w-full max-w-full rounded-lg border border-slate-300 bg-white px-2 text-base text-navy-950';
const retry = 'min-h-11 font-semibold text-sky-700 underline';
const panel = 'mb-4 min-w-0 rounded-xl border border-silver-300 bg-white p-4 text-sm text-navy-950';

function clock(date: Date) {
  const local = londonNow(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return local.date + 'T' + pad(Math.floor(local.minutes / 60)) + ':' + pad(local.minutes % 60);
}

// The device may be in another time zone. Reject missing or repeated UK
// clock times on changeover days instead of silently selecting an instant.
function instant(value: string) {
  const time = Date.parse(value + ':00Z');
  if (!Number.isFinite(time)) return null;
  const matches = [new Date(time), new Date(time - 3600000)].filter(date => clock(date) === value);
  return matches.length === 1 ? matches[0].toISOString() : null;
}

function FollowUpEditor({ path, record, canRecordLoss, reload }: {
  path: string; record: RecordData; canRecordLoss: boolean; reload: () => void;
}) {
  const initial = record.firstReplyAt ? clock(new Date(record.firstReplyAt)) : '';
  const [time, setTime] = useState(initial);
  const [accepted, setAccepted] = useState(record.accepted);
  const [lost, setLost] = useState(record.lost);
  const [reason, setReason] = useState(record.reason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(record);
  const submittedTime = saved.firstReplyAt ? clock(new Date(saved.firstReplyAt)) : '';
  const dirty = time !== submittedTime || accepted !== saved.accepted || lost !== saved.lost || reason !== saved.reason;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    const firstReplyAt = time === submittedTime ? saved.firstReplyAt : time ? instant(time) : null;
    if (time && !firstReplyAt) return setError('Check the time. This London clock time is missing or repeated when the clocks change.');
    if (firstReplyAt && Date.parse(firstReplyAt) > Date.now()) return setError('Enter a reply time in the past.');
    setError('');
    setBusy(true);
    try {
      const body: RecordData = { firstReplyAt, accepted, lost, reason, revision: saved.revision };
      const result = await authFetch<RecordData>(path, { method: 'POST', body: JSON.stringify(body) });
      if (result?.revision !== saved.revision + 1) throw new Error('Reload to check whether the changes were saved.');
      setSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this follow-up.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} onChange={() => setError('')}>
      <fieldset className="min-w-0" disabled={busy}>
        <div className="mt-3 grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="block font-medium">First personal reply · London time
              <input type="datetime-local" className={field} value={time} onChange={e => setTime(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-x-4">
              <button type="button" className={retry} onClick={() => { setTime(clock(new Date())); setError(''); }}>Use current time</button>
              {time && <button type="button" className={retry} onClick={() => { setTime(''); setError(''); }}>Clear time</button>}
            </div>
          </div>
          <div className="min-w-0">
            <label className="flex min-h-11 items-center gap-2 font-medium">
              <input className="h-5 w-5 shrink-0" type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
              Customer agreed the job
            </label>
            {(canRecordLoss || saved.lost) && <label className="flex min-h-11 items-center gap-2 font-medium">
              <input className="h-5 w-5 shrink-0" type="checkbox" checked={lost} onChange={e => {
                setLost(e.target.checked);
                if (!e.target.checked) setReason(null);
              }} />
              Job lost
            </label>}
            {lost && <label className="block font-medium">Reason the customer gave (optional)
              <select value={reason || ''} className={field} onChange={e => setReason((e.target.value || null) as RecordData['reason'])}>
                <option value="">Reason unknown</option>
                {Object.entries(reasons).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>}
          </div>
        </div>
        {lost && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-950">Recording a loss removes routine follow-up from the list. Any active hold remains open until it expires or is closed separately.</p>}
        <p className="mt-2 text-xs leading-relaxed text-navy-700">Leave unknown details blank. An expired hold alone does not mean the job was lost. Saving here sends no messages and cannot confirm a booking or change payment.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button className="min-h-11 rounded-lg bg-navy-900 px-4 font-semibold text-white disabled:opacity-60" disabled={!dirty} type="submit">
            {busy ? 'Saving…' : 'Save follow-up'}
          </button>
          {!dirty && saved.revision > record.revision && <p role="status" className="text-emerald-800">Follow-up saved.</p>}
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-2 text-red-800">{error} <button type="button" className={retry} onClick={reload}>Reload saved details</button></p>}
    </form>
  );
}

export function BookingFollowUp({ bookingId, canRecordLoss = true }: { bookingId: string; canRecordLoss?: boolean }) {
  const path = '/api/bookings/' + encodeURIComponent(bookingId) + '?action=follow-up';
  const [data, setData] = useState<{ path: string; record: RecordData | null }>();
  const [attempt, setAttempt] = useState(0);
  function reload() { setData(undefined); setAttempt(n => n + 1); }

  useEffect(() => {
    let active = true;
    authFetch<RecordData>(path).then(record => {
      if (!Number.isInteger(record?.revision) || (record.firstReplyAt && !Number.isFinite(Date.parse(record.firstReplyAt)))) {
        throw new Error('Unavailable');
      }
      if (active) setData({ path, record });
    }).catch(() => { if (active) setData({ path, record: null }); });
    return () => { active = false; };
  }, [path, attempt]);

  return (
    <section className={panel} aria-label="Manual follow-up">
      <h2 className="text-base font-semibold">Manual follow-up</h2>
      <p className="mt-1 text-navy-700">Check the last conversation first. Exclude automatic replies.</p>
      {data?.path !== path ? <p className="mt-3">Checking saved details…</p> : data.record
        ? <FollowUpEditor key={path} path={path} record={data.record} canRecordLoss={canRecordLoss} reload={reload} />
        : <p>Follow-up unavailable for this booking. <button type="button" className={retry} onClick={reload}>Check again</button></p>}
    </section>
  );
}

function Metrics({ items }: { items: [string, number][] }) {
  return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {items.map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-xs font-medium text-navy-700">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}

export function WeeklyBookingSummary() {
  const [weeks, setWeeks] = useState<Week[] | null>();
  const [selected, setSelected] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    authFetch<{weeks: Week[]}>('/api/dashboard-summary?view=weekly').then(data => {
      if (active) setWeeks(data?.weeks?.length ? data.weeks : null);
    }).catch(() => { if (active) setWeeks(null); });
    return () => { active = false; };
  }, [attempt]);
  const week = weeks?.find(w => w.weekStart === selected) || weeks?.[0];

  return (
    <section className={panel} aria-label="Weekly bookings">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-base font-semibold">Weekly bookings</h2>
        <button type="button" className={retry} disabled={weeks === undefined} onClick={() => { setWeeks(undefined); setAttempt(n => n + 1); }}>
          {weeks === null ? 'Retry weekly totals' : 'Refresh totals'}
        </button>
      </div>
      {week ? <>
        <label className="mb-3 block font-medium">Week starting
          <select className={field} value={week.weekStart} onChange={e => setSelected(e.target.value)}>
            {weeks?.map((w, i) => <option key={w.weekStart} value={w.weekStart}>{formatUkDate(w.weekStart)}{i === 0 ? ' · so far' : ''}</option>)}
          </select>
        </label>
        <Metrics items={[[ 'Saved', week.saved ], [ 'Offered', week.offered ], [ 'Accepted', week.accepted ], [ 'Deposit paid', week.paid ]]} />
        <h3 className="mb-2 mt-4 font-semibold">Follow-up and current outcomes</h3>
        <Metrics items={[[ 'Personal reply', week.replied ], [ 'Confirmed', week.confirmed ], [ 'Lost', week.lost ], [ 'Unknown', week.unknown ]]} />
        <details className="mt-2 text-sm leading-relaxed text-navy-700">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">How these totals work</summary>
          <p>Bookings are grouped by the week they were saved, from Monday in London. Flagged and labelled tests are excluded. Each booking counts once per stage, even after later changes.</p>
          <p className="mt-2">Offered means an agreement was issued. Accepted means staff recorded that the customer agreed. Deposit paid counts a deposit that confirmed the booking. It excludes balance payments and counts the original deposit even after a refund.</p>
          <p className="mt-2">Personal replies are logged by staff. Confirmed includes completed work. Only recorded losses count as lost. Other outcomes stay unknown.</p>
        </details>
      </> : <p>{weeks === null ? 'Weekly totals are unavailable.' : 'Checking weekly totals…'}</p>}
    </section>
  );
}
