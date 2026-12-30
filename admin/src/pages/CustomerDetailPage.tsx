import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { authFetch, ApiError } from '../lib/authFetch';
import type { CustomerHistoryResponse, CustomerDuplicateWarning } from '../types/customer';
import type { ManualBookingInput, ManualBookingResponse } from '../types/customer';
import { customerTypeLabel } from '../lib/format';
import ManualBookingModal from '../components/ManualBookingModal';
import CustomerActivity from '../components/CustomerActivity';
import { customerSourceChoice } from '../lib/customerSource';
import { useAuth } from '../auth/useAuth';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import { CardListSkeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import CopyReviewLink from '../components/CopyReviewLink';
import CompletionReportsSection from '../components/CompletionReportsSection';
import {
  formatMoney, formatDateTime, telHref, whatsappHref, mailtoHref,
  appointmentStatusBadge, invoiceDocumentStatusBadge, invoicePaymentStatusBadge,
} from '../lib/format';

type State = { customerId?: string } & (
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: CustomerHistoryResponse });

// Customer detail + derived history. Bookings are matched by email/phone
// (not a hard FK — see admin/api/_lib/customerLifecycle.js's header for
// why); invoices/receipts are matched by the exact billing/service
// customer link. Never renders a confirmation token or any credential —
// every list here comes from the same explicit-allowlist card mappers used
// on the bookings/invoices/receipts list pages themselves.
export default function CustomerDetailPage() {
  const { admin } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const duplicateWarnings = (location.state as { duplicateWarnings?: CustomerDuplicateWarning[] } | null)?.duplicateWarnings || [];
  const [dismissedWarningKey, setDismissedWarningKey] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const activeCustomer = useRef(id);
  activeCustomer.current = id;

  useEffect(() => {
    let active = true;
    if (!id) return;
    activeCustomer.current = id;
    setState({ customerId: id, status: 'loading' });
    setShowBookingModal(false);
    setActionError(null);
    authFetch<CustomerHistoryResponse>(`/api/customers/${id}`)
      .then((data) => { if (active) setState({ customerId: id, status: 'success', data }); })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) setState({ customerId: id, status: 'not-found' });
        else setState({ customerId: id, status: 'error', message: err instanceof ApiError ? err.message : 'Could not load this customer.' });
      });
    return () => { active = false; if (activeCustomer.current === id) activeCustomer.current = undefined; };
  }, [id, retry]);

  async function handleCreateBooking(input: ManualBookingInput) {
    if (!id) return;
    const result = await authFetch<ManualBookingResponse>(`/api/customers/${id}?action=bookings`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (activeCustomer.current !== id) return;
    setShowBookingModal(false);
    navigate(`/bookings/${result.bookingId}`);
  }

  if (state.customerId !== id || state.status === 'loading') {
    return <div className="px-4 py-6 sm:px-6"><CardListSkeleton count={1} /></div>;
  }
  if (state.status === 'not-found') {
    return (
      <div className="px-4 py-6 sm:px-6">
        <EmptyState title="Customer not found" description="It may have been removed, or the link may be incorrect." action={<Link to="/customers" className="text-sm text-sky-600 hover:text-sky-700">Back to customers</Link>} />
      </div>
    );
  }
  if (state.status === 'error') {
    return <div className="px-4 py-6 sm:px-6"><ErrorState message={state.message} onRetry={() => setRetry((attempt) => attempt + 1)} /></div>;
  }

  const c = state.data;
  const tel = telHref(c.phone);
  const whatsapp = whatsappHref(c.phone);
  const mail = mailtoHref(c.email);

  return (
    <div className="px-4 py-6 sm:px-6">
      <Link to="/customers" className="mb-3 inline-block text-sm text-sky-600 hover:text-sky-700">← Customers</Link>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-semibold text-xl text-navy-950">{c.name}</h1>
          <p className="text-sm text-navy-700">{customerTypeLabel(c.customerType)}</p>
        </div>
        <Link to={`/customers/${c.id}/edit`} className="min-h-11 flex items-center rounded-lg border border-silver-300 px-3.5 text-sm font-medium text-navy-900 hover:bg-silver-100">
          Edit
        </Link>
      </div>

      {actionError && <p role="alert" className="mb-3 text-sm text-red-600">{actionError}</p>}

      {duplicateWarnings.length > 0 && dismissedWarningKey !== location.key && (
        <section role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-amber-950">Customer saved — possible duplicate</p>
          <p className="mt-1 text-sm text-amber-900">Nothing was merged. Review these existing records before creating another booking or invoice.</p>
          <ul className="mt-2 space-y-1 text-sm text-amber-950">
            {duplicateWarnings.map((warning, index) => <li key={`${warning.customer.id}-${index}`}><Link className="font-semibold underline" to={`/customers/${warning.customer.id}`}>{warning.customer.name}</Link> · matches by {warning.type === 'postcode_name' ? 'postcode and a similar name' : warning.type}</li>)}
          </ul>
          <button type="button" onClick={() => setDismissedWarningKey(location.key)} className="mt-3 min-h-11 rounded-lg border border-amber-300 px-3 text-sm font-semibold text-amber-950">Dismiss duplicate warning</button>
        </section>
      )}

      <Section title="Quick actions">
        <div className="flex flex-wrap gap-2">
          <QuickAction label="Call" href={tel} disabled={!tel} />
          <QuickAction label="WhatsApp" href={whatsapp} disabled={!whatsapp} />
          <QuickAction label="Email" href={mail} disabled={!mail} />
          <Link to={`/customers/${c.id}/email`} className="min-h-11 flex items-center rounded-lg bg-sky-700 px-3.5 text-sm font-semibold text-white hover:bg-sky-800">Write email in CRM</Link>
          <button type="button" onClick={() => { setActionError(null); setShowBookingModal(true); }} className="min-h-11 rounded-lg border border-silver-300 px-3.5 text-sm font-medium text-navy-900 hover:bg-silver-100">
            Create booking
          </button>
          <Link to={`/invoices/new?customerId=${c.id}`} className="min-h-11 flex items-center rounded-lg bg-navy-950 px-3.5 text-sm font-semibold text-white hover:bg-navy-900">
            Create invoice
          </Link>
        </div>
      </Section>

      {c.activity && <CustomerActivity key={c.id} customer={c} />}

      <Section title="Ask for a review">
        <p className="mb-3 text-sm text-navy-700">For work you have completed, prepare an editable email or copy the public Google review link. Nothing is sent automatically.</p>
        <div className="flex flex-wrap items-start gap-2">
          <Link to={`/customers/${c.id}/email?template=review`} className="min-h-11 flex items-center rounded-lg border border-silver-300 px-3.5 text-sm font-medium text-navy-900 hover:bg-silver-100">Prepare review email</Link>
          <CopyReviewLink />
        </div>
        {!c.email && <p className="mt-2 text-sm text-navy-700">No email address is saved. Copy the link for your existing conversation, or enter a checked address in the email composer.</p>}
      </Section>

      <Section title="Contact details">
        <dl className="space-y-1.5 text-sm">
          <Row label="Email" value={c.email || 'Not recorded'} />
          <Row label="Phone" value={c.phone || 'Not recorded'} />
          <Row label="Address" value={[c.address, c.postcode].filter(Boolean).join(', ') || 'Not recorded'} />
          <Row label="Source" value={customerSourceChoice(c.source, c.notes) === 'checkatrade' ? 'Checkatrade' : c.source.replace('_', ' ')} />
          <Row label="Preferred contact" value={c.preferredContactMethod || 'Not specified'} />
        </dl>
      </Section>

      <Section title="Balances">
        <dl className="space-y-1.5 text-sm">
          <Row label="Outstanding balance" value={formatMoney(c.outstandingBalance)} strong />
          <Row label="Total paid" value={formatMoney(c.totalPaid)} />
        </dl>
        <p className="mt-1 text-xs text-navy-500">Calculated from issued, non-void invoices only.</p>
      </Section>

      {c.notes && (
        <Section title="Notes">
          <p className="whitespace-pre-wrap text-sm text-navy-700">{c.notes}</p>
        </Section>
      )}

      <Section title={`Bookings (${c.bookings.length})`}>
        {c.bookings.length === 0 && <p className="text-sm text-navy-500">No bookings matched to this customer yet.</p>}
        {c.bookings.length > 0 && (
          <ul className="space-y-2">
            {c.bookings.map((b) => (
              <li key={b.id} className="border-t border-silver-200 pt-2 first:border-t-0 first:pt-0">
                <Link to={`/bookings/${b.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-sky-600">
                  <span>{b.bookingRef || b.service || 'Booking'}{b.match === 'contact' && <small className="block text-amber-800">Contact match · check identity</small>}</span>
                  <StatusBadge {...appointmentStatusBadge(b)} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Invoices (${c.invoices.length})`}>
        {c.invoices.length === 0 && <p className="text-sm text-navy-500">No invoices for this customer yet.</p>}
        {c.invoices.length > 0 && (
          <ul className="space-y-2">
            {c.invoices.map((i) => (
              <li key={i.id} className="border-t border-silver-200 pt-2 first:border-t-0 first:pt-0">
                <Link to={`/invoices/${i.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-sky-600">
                  <span>{i.invoiceNumber || 'Draft'}</span>
                  <span className="flex gap-1">
                    {i.supersededByInvoiceId ? <StatusBadge label="Replaced" className="bg-silver-100 text-navy-700" /> : <>
                      <StatusBadge {...invoiceDocumentStatusBadge(i.documentStatus)} />
                      {i.documentStatus === 'issued' && <StatusBadge {...invoicePaymentStatusBadge(i.paymentStatus)} />}
                    </>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Receipts (${c.receipts.length})`}>
        {c.receipts.length === 0 && <p className="text-sm text-navy-500">No receipts for this customer yet.</p>}
        {c.receipts.length > 0 && (
          <ul className="space-y-2">
            {c.receipts.map((r) => (
              <li key={r.id} className="border-t border-silver-200 pt-2 first:border-t-0 first:pt-0">
                <Link to={`/receipts/${r.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-sky-600">
                  <span>{r.receiptNumber}</span>
                  <span className="text-navy-700">{formatMoney(r.totalPaid)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {import.meta.env.VITE_COMPLETION_REPORTS_ENABLED === 'true' && <CompletionReportsSection customerId={c.id} />}
      <p className="text-xs text-navy-500">Customer added {formatDateTime(c.createdAt)}</p>

      {showBookingModal && <ManualBookingModal ownerId={admin?.id || ''} customerId={c.id} customerEmail={c.email} onClose={() => setShowBookingModal(false)} onCreate={handleCreateBooking} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-500">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-navy-700">{label}</dt>
      <dd className={strong ? 'font-semibold text-navy-950' : 'text-navy-950'}>{value}</dd>
    </div>
  );
}

function QuickAction({ label, href, disabled }: { label: string; href: string | null; disabled: boolean }) {
  const className = 'min-h-11 rounded-lg border border-silver-300 px-3.5 text-sm font-medium text-navy-900 hover:bg-silver-100 disabled:opacity-40';
  if (disabled || !href) {
    return <button type="button" disabled className={className}>{label}</button>;
  }
  return (
    <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noopener noreferrer' : undefined} className={`${className} flex items-center`}>
      {label}
    </a>
  );
}
