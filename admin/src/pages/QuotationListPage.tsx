import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ErrorState from '../components/ErrorState';
import QuotationSourcePicker from '../components/QuotationSourcePicker';
import { CardListSkeleton } from '../components/Skeleton';
import { authFetch } from '../lib/authFetch';
import { displayDate, optionPrice, quotationExpired, quotationStatusLabel, quotationUrl } from '../lib/quotation';
import type { QuotationList } from '../types/quotation';

const linkButton = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-navy-950 px-4 text-sm font-semibold text-white';
const pageButton = 'min-h-11 rounded-lg border border-silver-300 bg-white px-4 text-sm font-medium disabled:opacity-40';

export default function QuotationListPage() {
  const [params, setParams] = useSearchParams();
  const bookingId = params.get('bookingId');
  const requestId = params.get('requestId');
  const page = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
  const [data, setData] = useState<QuotationList | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = quotationUrl({ bookingId, requestId, page: String(page) });
  useEffect(() => {
    let current = true;
    setData(null); setError('');
    authFetch<QuotationList>(path).then(result => {
      if (current) setData(result);
    }).catch(reason => {
      if (current) setError(reason instanceof Error ? reason.message : 'Could not load quotations.');
    });
    return () => { current = false; };
  }, [path, attempt]);

  function goToPage(number: number) {
    const next = new URLSearchParams(params);
    if (number === 1) next.delete('page');
    else next.set('page', String(number));
    setParams(next);
  }

  const source = new URLSearchParams();
  if (bookingId) source.set('bookingId', bookingId);
  if (requestId) source.set('requestId', requestId);
  return <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold text-navy-950">Quotations</h1>
      <Link className={linkButton} to={'/quotations/new' + (source.size ? '?' + source.toString() : '')}>
        {source.size ? 'New quotation for this request' : 'New quotation'}
      </Link>
    </div>
    {source.size > 0
      ? <div className="mb-4 flex flex-wrap items-center gap-4 text-sm"><span>Showing quotations for this request</span><Link className="underline" to="/quotations">View all quotations</Link></div>
      : <QuotationSourcePicker />}
    {error ? <ErrorState message={error} onRetry={() => setAttempt(n => n + 1)} />
      : !data ? <CardListSkeleton count={3} />
      : <>
        {data.quotations.length ? <ul className="divide-y divide-silver-200 overflow-hidden rounded-xl border border-silver-300 bg-white">
          {data.quotations.map(q => <li key={q.id}><Link className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 hover:bg-silver-50 focus-visible:outline-sky-600" to={'/quotations/' + q.id}>
            <div className="min-w-0">
              <p className="text-xs font-medium text-navy-600">{q.reference} · {displayDate(q.createdAt)}</p>
              <p className="break-words font-semibold text-navy-950">{q.document.customerName || 'Customer details pending'}</p>
              {q.document.service && <p className="break-words text-sm text-navy-700">{q.document.service}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium">{q.acceptedOption != null && q.document.options[q.acceptedOption]
                ? optionPrice(q.document.options[q.acceptedOption])
                : q.document.options.length === 1 ? optionPrice(q.document.options[0]) : q.document.options.length + ' options'}</span>
              {(q.status === 'issued' || q.status === 'sent') && q.document.validUntil && <span className="text-xs text-navy-700">
                {quotationExpired(q.document.validUntil)
                  ? <strong className="text-amber-800">Expired {displayDate(q.document.validUntil)}</strong>
                  : 'Valid until ' + displayDate(q.document.validUntil)}
              </span>}
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-navy-800">{quotationStatusLabel[q.status]}</span>
            </div>
          </Link></li>)}
        </ul> : <p className="rounded-xl border border-silver-300 bg-white px-4 py-6 text-sm text-navy-700">No quotations {source.size ? 'for this request ' : ''}yet.</p>}
        {(page > 1 || data.hasMore) && <nav aria-label="Quotation pages" className="mt-4 flex items-center gap-3">
          <button className={pageButton} disabled={page <= 1} onClick={() => goToPage(page - 1)}>Previous</button>
          <span className="text-sm">Page {page}</span>
          <button className={pageButton} disabled={!data.hasMore} onClick={() => goToPage(page + 1)}>Next</button>
        </nav>}
      </>}
  </div>;
}
