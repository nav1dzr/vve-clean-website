import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authFetch } from '../lib/authFetch';
import { useAuth } from '../auth/useAuth';
import { enquiryDetailsPath, type Enquiry, type EnquiryBookingContext } from '../types/enquiry';
import EnquiryBookingDraft from '../components/EnquiryBookingDraft';
import QuotationSourceActions from '../components/QuotationSourceActions';
const statuses = ['new', 'contacted', 'qualified', 'closed'];
const field = 'min-h-11 rounded-lg border border-silver-300 bg-white p-3 text-navy-950';
export default function EnquiriesPage() {
  const { admin } = useAuth();
  const [params] = useSearchParams();
  const selectedId = params.get('enquiry');
  const [draftEnquiry, setDraftEnquiry] = useState<Enquiry | null>(null);
  const [linkedBooking, setLinkedBooking] = useState<EnquiryBookingContext['booking']>(null);
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [filter, setFilter] = useState('new');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [checkedDestinations, setCheckedDestinations] = useState<Record<string, boolean>>({});
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const loadVersion = useRef(0);
  useEffect(() => { setDraftEnquiry(null); }, [selectedId]);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setWithdrawing(null);
    setBusy(true); setError('');
    try {
      if (selectedId) {
        const detail = await authFetch<EnquiryBookingContext>(enquiryDetailsPath(selectedId));
        if (version === loadVersion.current) {
          setRows([detail.enquiry]); setTotal(1); setLinkedBooking(detail.booking);
        }
        return;
      }
      setLinkedBooking(null);
      const data = await authFetch<{ enquiries: Enquiry[]; total: number }>(`/api/search?resource=enquiries&status=${filter}&offset=${offset}`);
      if (version === loadVersion.current) { setRows(data.enquiries); setTotal(data.total); }
    } catch (e) { if (version === loadVersion.current) setError(e instanceof Error ? e.message : 'Enquiries could not be loaded.'); }
    finally { if (version === loadVersion.current) setBusy(false); }
  }, [filter, offset, selectedId]);
  useEffect(() => { void load(); return () => { loadVersion.current += 1; }; }, [load]);
  const act = async (row: Enquiry, action: 'update' | 'retry' | 'withdraw-measurement') => {
    setBusy(true); setError(''); setNotice('');
    try {
      const choice = action === 'withdraw-measurement'
        ? { confirmWithdrawal: withdrawing === row.id }
        : { status: row.status, notes: row.notes || '', confirmRetry: checkedDestinations[row.id] === true };
      await authFetch('/api/search?resource=enquiries', { method: 'POST', body: JSON.stringify({ id: row.id, action, expectedUpdatedAt: row.updated_at, ...choice }) });
      if (action === 'update') setEditingId(null);
      setCheckedDestinations(values => ({ ...values, [row.id]: false }));
      setNotice(action === 'withdraw-measurement' ? 'Advertising measurement consent withdrawn for this enquiry.'
        : action === 'update' ? 'Enquiry updated.' : 'Delivery checked. See the channel results below.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };
  const edit = (id: string, patch: Partial<Enquiry>) => { setEditingId(id); setRows(items => items.map(item => item.id === id ? { ...item, ...patch } : item)); };
  return <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
    <h1 className="text-2xl font-semibold text-navy-950">Website enquiries</h1>
    <p className="text-navy-700">Every saved contact form is kept here, including messages whose email notification failed.</p>
    {selectedId && <Link className="inline-flex min-h-11 items-center font-semibold text-sky-700 underline" to="/enquiries">Back to all enquiries</Link>}
    <div className="flex flex-wrap items-center gap-3">
      {!selectedId && <><label htmlFor="enquiry-filter">Show</label><select id="enquiry-filter" className={field} disabled={busy || !!editingId} value={filter} onChange={e => { setFilter(e.target.value); setOffset(0); }}><option value="all">All enquiries</option>{statuses.map(s => <option key={s} value={s}>{s}</option>)}</select></>}
      <button className={field} disabled={busy || !!editingId} onClick={() => void load()}>Refresh</button>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}<p role="status" className="text-navy-700">{busy ? 'Working…' : notice}</p>
    {editingId && <p className="text-sm text-navy-700">Save or discard your changes before refreshing, changing view or retrying notifications.</p>}
    {!busy && !rows.length && !error && <p>No enquiries in this view.</p>}
    {rows.map(row => <article key={row.id} className="space-y-4 rounded-xl border border-silver-300 bg-white p-5">
      <div><h2 className="text-lg font-semibold">{row.full_name}</h2><p className="text-sm text-navy-700">{new Date(row.created_at).toLocaleString('en-GB')} · {row.service || 'Service not selected'}</p></div>
      <div className="flex flex-wrap gap-4"><a className="break-all text-sky-700 underline" href={`mailto:${encodeURIComponent(row.email)}`}>{row.email}</a>{row.phone && <a className="text-sky-700 underline" href={`tel:${row.phone.replace(/[^+\d]/g, '')}`}>{row.phone}</a>}</div>
      <p className="whitespace-pre-wrap break-words">{row.message}</p>
      {admin?.id && <div className="flex flex-wrap items-center gap-3">
        {!editingId && <QuotationSourceActions requestId={row.id} />}
        {selectedId === row.id && linkedBooking
          ? <Link className="font-semibold text-sky-700 underline" to={'/bookings/' + linkedBooking.id}>Open linked booking {linkedBooking.reference || ''}</Link>
          : <button type="button" disabled={busy || !!editingId} className={field + ' font-semibold disabled:opacity-50'}
            onClick={() => setDraftEnquiry(row)}>Start booking draft</button>}
      </div>}
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <label className="grid gap-1">Status<select className={field} disabled={busy || (!!editingId && editingId !== row.id)} value={row.status} onChange={e => edit(row.id, { status: e.target.value })}>{statuses.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="grid gap-1">Staff notes<textarea className={field} disabled={busy || (!!editingId && editingId !== row.id)} maxLength={5000} value={row.notes || ''} onChange={e => edit(row.id, { notes: e.target.value })} /></label>
      </div>
      <button className={`${field} font-semibold`} disabled={busy || (!!editingId && editingId !== row.id)} onClick={() => void act(row, 'update')}>Save enquiry</button>
      {editingId === row.id && <button className={`${field} ml-2`} disabled={busy} onClick={() => { setEditingId(null); void load(); }}>Discard unsaved edits</button>}
      {row.advertising_consent === true && <details>
        <summary className="cursor-pointer py-2 font-medium">Advertising measurement consent</summary>
        <p className="my-2 text-sm text-navy-700">Withdraw consent for this enquiry and its linked booking. This keeps the enquiry and leaves email preferences unchanged. Reports already sent cannot be recalled here.</p>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy || !!editingId}
          checked={withdrawing === row.id} onChange={e => setWithdrawing(e.target.checked ? row.id : null)} />
          The customer asked to withdraw advertising measurement consent.</label>
        <button className={field} disabled={busy || !!editingId || withdrawing !== row.id}
          onClick={() => void act(row, 'withdraw-measurement')}>Withdraw measurement consent</button>
      </details>}
      <details><summary className="cursor-pointer py-2 font-medium">Notification delivery</summary>
        <ul className="space-y-1 py-2 text-sm">{Object.entries(row.delivery || {}).map(([name, result]) => <li key={name}>{name}: {result.status}{result.error ? ` — ${result.error}` : ''}</li>)}</ul>
        <p className="mb-3 text-sm text-navy-700">A timeout can occur after a message arrives. Check your inbox before retrying. Channels already marked sent are skipped.</p>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={checkedDestinations[row.id] || false} onChange={e => setCheckedDestinations(values => ({ ...values, [row.id]: e.target.checked }))} />I checked the destinations and want to retry missing notifications.</label>
        <button className={field} disabled={busy || !!editingId || !checkedDestinations[row.id]} onClick={() => void act(row, 'retry')}>Retry unconfirmed notifications</button>
      </details>
    </article>)}
    {!selectedId && <div className="flex items-center justify-between gap-3"><button className={field} disabled={busy || !!editingId || offset === 0} onClick={() => setOffset(v => Math.max(0, v - 30))}>Previous</button><span>{total ? `${offset + 1}–${Math.min(offset + 30, total)} of ${total}` : '0 enquiries'}</span><button className={field} disabled={busy || !!editingId || offset + 30 >= total} onClick={() => setOffset(v => v + 30)}>Next</button></div>}
    {draftEnquiry && admin?.id && <EnquiryBookingDraft key={draftEnquiry.id} enquiry={draftEnquiry} ownerId={admin.id}
      onClose={() => setDraftEnquiry(null)} />}
  </div>;
}
