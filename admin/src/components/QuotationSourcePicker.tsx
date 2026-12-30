import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authFetch } from '../lib/authFetch';
import type { BookingListResponse } from '../types/booking';
import type { Enquiry } from '../types/enquiry';

type Choice = { id: string; name: string; detail: string };
type Kind = 'bookingId' | 'requestId';
type Results = { rows: Choice[]; more: boolean };
const control = 'min-h-11 rounded-lg border border-silver-300 bg-white px-3 text-sm font-semibold text-navy-900';

function Requests({ kind }: { kind: Kind }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Results | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    async function read(): Promise<Results> {
      if (kind === 'bookingId') {
        const data = await authFetch<BookingListResponse>('/api/bookings?status=new&records=live&sort=newest&pageSize=10&page=' + page);
        return { rows: data.results.map(b => ({
          id: b.id, name: b.fullName || 'Unnamed request', detail: [b.bookingRef, b.service, b.postcode].filter(Boolean).join(' · '),
        })), more: data.hasMore };
      }
      const data = await authFetch<{ enquiries: Enquiry[]; total: number }>('/api/search?resource=enquiries&status=all&offset=' + ((page - 1) * 30));
      return { rows: data.enquiries.map(e => ({ id: e.id, name: e.full_name || 'Unnamed enquiry',
        detail: [e.service, new Date(e.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · '),
      })), more: page * 30 < data.total };
    }
    read().then(data => { if (active) setResult(data); }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : 'Could not load requests.');
    });
    return () => { active = false; };
  }, [kind, page, retry]);
  return <>
    {error ? <p role="alert" className="text-sm text-red-800">{error} <button type="button" className={control} onClick={() => setRetry(n => n + 1)}>Try again</button></p>
      : !result ? <p role="status" className="text-sm text-navy-700">Loading requests…</p>
      : result.rows.length ? <ul className="divide-y divide-silver-200">{result.rows.map(row => <li key={row.id}>
        <Link className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm hover:bg-sky-50" to={'/quotations/new?' + new URLSearchParams({ [kind]: row.id })}>
          <span><strong className="block text-navy-950">{row.name}</strong><span className="break-words text-navy-700">{row.detail}</span></span>
          <span aria-hidden="true" className="text-lg text-sky-700">→</span>
        </Link>
      </li>)}</ul> : <p className="text-sm text-navy-700">No requests in this view.</p>}
    {result && (page > 1 || result.more) && <div className="flex gap-2">
      <button className={control} type="button" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Previous</button>
      <button className={control} type="button" disabled={!result.more} onClick={() => setPage(n => n + 1)}>Next</button>
    </div>}
  </>;
}

export default function QuotationSourcePicker() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('bookingId');
  return <section className="rounded-xl border border-silver-300 bg-white p-4">
    <button type="button" aria-expanded={open} onClick={() => setOpen(current => !current)} className="flex min-h-11 w-full items-center justify-between text-left font-semibold text-navy-950">
      Create from a customer request <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <div className="space-y-3">
      <label className="grid gap-1 text-sm text-navy-700">Choose a request from
        <select className={control} value={kind} onChange={e => setKind(e.target.value as Kind)}>
          <option value="bookingId">New bookings</option><option value="requestId">Website enquiries</option>
        </select>
      </label>
      <Requests key={kind} kind={kind} />
    </div>}
  </section>;
}
