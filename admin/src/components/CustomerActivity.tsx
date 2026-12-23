import { useState } from 'react';
import { Link } from 'react-router-dom';
import { appointmentStatusBadge, formatDateTime, invoicePaymentStatusBadge } from '../lib/format';
import type { CustomerActivityEntry, CustomerHistoryResponse } from '../types/customer';

const labels = {
  enquiry: 'Enquiry', booking: 'Booking', quotation: 'Quotation', report: 'Completion report',
  invoice: 'Invoice', receipt: 'Receipt', email: 'Email', profile: 'Customer profile',
};
type Entry = Omit<CustomerActivityEntry, 'type'> & { type: keyof typeof labels };

function destination(entry: Entry, customerId: string) {
  const id = encodeURIComponent(entry.id);
  switch (entry.type) {
    case 'profile': return null;
    case 'email': return '/customers/' + customerId + '/email';
    case 'enquiry': return '/enquiries?enquiry=' + id;
    case 'report': return '/completion-reports?id=' + id;
    default: return '/' + entry.type + 's/' + id;
  }
}

export default function CustomerActivity({ customer }: { customer: CustomerHistoryResponse }) {
  const [filter, setFilter] = useState('');
  const [count, setCount] = useState(5);
  const { activity, bookings, invoices, receipts } = customer;
  if (!activity) return null;
  const rows: Entry[] = [
    ...activity.entries,
    ...bookings.map(b => ({ type: 'booking' as const, id: b.id, at: b.createdAt, possible: b.match === 'contact',
      reference: b.bookingRef || b.service || '', status: appointmentStatusBadge(b).label })),
    ...invoices.map(i => ({ type: 'invoice' as const, id: i.id, at: i.createdAt, reference: i.invoiceNumber || '',
      status: i.supersededByInvoiceId ? 'Replaced' : i.documentStatus === 'issued'
        ? invoicePaymentStatusBadge(i.paymentStatus).label : i.documentStatus })),
    ...receipts.map(r => ({ type: 'receipt' as const, id: r.id, at: r.createdAt, reference: r.receiptNumber || '', status: 'Recorded' })),
  ];
  const matches = rows.filter(r => !filter || r.type === filter).sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
  return <section aria-label="Customer activity" className="mb-4 rounded-xl border border-silver-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-navy-950">Recent activity</h2>
      <select aria-label="Filter customer activity" value={filter} onChange={e => { setFilter(e.target.value); setCount(5); }}
        className="min-h-11 max-w-full rounded-lg border border-silver-300 bg-white px-3 text-sm text-navy-900">
        <option value="">All activity</option>
        {Object.entries(labels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
      </select>
    </div>
    <p className="mt-1 text-xs text-navy-600">Open a record to see its history. Check contact matches before using them.</p>
    {activity.unavailable.length > 0 && <p role="status" className="mt-2 text-sm text-amber-900">Couldn’t load {activity.unavailable.join(', ')}. Refresh to try again.</p>}
    {matches.length === 0 && <p className="mt-3 text-sm text-navy-600">No matching activity to show.</p>}
    <ol className="mt-2 divide-y divide-silver-200 text-sm">
      {matches.slice(0,count).map(row => {
        const to = destination(row, customer.id);
        const content = <>
          <span className="font-semibold">{labels[row.type]}{row.reference && ' · ' + row.reference}</span>
          <span className="block text-xs text-navy-600"><time dateTime={row.at}>{formatDateTime(row.at)}</time> · <span className="capitalize">{row.status.replace(/_/g, ' ')}</span></span>
          {row.possible && <span className="text-xs font-medium text-amber-800">Contact match only</span>}
        </>;
        return <li key={row.type + row.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
          {to ? <Link className="min-w-0 flex-1 basis-44 break-words py-2 text-sky-800 hover:underline" to={to}>{content}</Link>
            : <div className="py-2 text-navy-800">{content}</div>}
          {row.invoiceId && <Link className="flex min-h-11 items-center text-sky-800 underline" to={'/invoices/' + row.invoiceId}>View invoice</Link>}
          {(row.type === 'booking' || row.type === 'enquiry') && !row.possible &&
            <Link className="flex min-h-11 items-center rounded-lg bg-sky-50 px-3 font-medium text-sky-800 hover:bg-sky-100"
              to={'/quotations/new?' + (row.type === 'booking' ? 'bookingId' : 'requestId') + '=' + encodeURIComponent(row.id)}>Create quotation</Link>}
        </li>;
      })}
    </ol>
    {matches.length > count && <button type="button" className="min-h-11 text-sm font-semibold text-sky-800" onClick={() => setCount(count + 10)}>Show more activity</button>}
    {activity.limited && <p className="text-xs text-navy-600">Some older records are only available in their own sections.</p>}
  </section>;
}
