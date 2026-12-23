import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { authFetch, ApiError } from '../lib/authFetch';
import type { InvoiceDetail, InvoiceDraftInput } from '../types/invoice';
import type { BookingDetail } from '../types/booking';
import type { Quotation } from '../types/quotation';
import { quotationUrl } from '../lib/quotation';
import type { CustomerDetail } from '../types/customer';
import InvoiceItemsForm, { emptyFormValue, type BookingCustomer, type InvoiceItemsFormValue } from '../components/InvoiceItemsForm';
import ErrorState from '../components/ErrorState';
import { CardListSkeleton } from '../components/Skeleton';
import { useAuth } from '../auth/useAuth';
import { clearInvoiceDraftRecovery } from '../lib/invoiceDraftRecovery';
import BookingBalancePaymentNotice from '../components/BookingBalancePaymentNotice';

type PrefillState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; sourceKey: string; value: InvoiceItemsFormValue; bookingId: string | null; bookingRefSnapshot: string | null; quotationRevision?: number; acceptedOption?: number; bookingCustomers?: BookingCustomer[] };

// /invoices/new — optionally prefilled from a booking via ?bookingId=, or
// from an existing customer via ?customerId= (used by the "Create invoice"
// quick action on the customer detail page). The booking prefill
// deliberately stays conservative: rather than guessing a line-item
// breakdown from the booking's free-form quote_config (whose shape isn't
// fixed/known here), it creates a single line item from the booking's
// service label and total price, which the admin edits/expands as needed —
// safer than fabricating an incorrect itemisation. The customer prefill
// only carries the customer's contact details across and links
// billingCustomerId — it never invents line items.
export default function InvoiceEditorPage() {
  const [searchParams] = useSearchParams();
  const quotationId = searchParams.get('quotationId');
  const bookingId = searchParams.get('bookingId');
  const customerId = searchParams.get('customerId');
  const navigate = useNavigate();
  const { admin } = useAuth();
  const documentKey = quotationId ? 'quotation:' + quotationId : bookingId ? 'booking:' + bookingId : customerId ? 'customer:' + customerId : 'new';
  const [prefill, setPrefill] = useState<PrefillState>(quotationId || bookingId || customerId ? { status: 'loading' } : { status: 'none' });
  const baseVersion = quotationId && prefill.status === 'ready'
    ? ['quote', prefill.quotationRevision, prefill.acceptedOption, prefill.value.depositApplied,
      ...(prefill.bookingCustomers ?? []).map(c => c.role + '-' + c.id)].join(':') : 'new';
  const recovery = admin ? { userId: admin.id, documentKey, baseVersion } : undefined;
  const [submitting, setSubmitting] = useState(false);
  const [prefillRetry, setPrefillRetry] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (quotationId) {
      setPrefill({ status: 'loading' });
      authFetch<{ quotation: Quotation; invoiceId?: string; depositPence?: number; bookingCustomers?: BookingCustomer[] }>(quotationUrl({ id: quotationId, invoice: '1' }))
        .then(({ quotation, invoiceId, depositPence, bookingCustomers }) => {
          if (cancelled) return;
          if (invoiceId) {
            navigate('/invoices/' + invoiceId, { replace: true });
            return;
          }
          const selected = quotation.acceptedOption;
          const option = selected != null ? quotation.document.options[selected] : null;
          if (quotation.status !== 'accepted' || selected == null || !option || !option.items.length || option.items.some(item => item.unitPence === null)) {
            setPrefill({ status: 'error', message: 'Record which quotation option the customer accepted before preparing an invoice.' });
            return;
          }
          if (quotation.id !== quotationId || !Number.isSafeInteger(quotation.revision) ||
              depositPence === undefined || !Number.isSafeInteger(depositPence) || depositPence < 0) {
            setPrefill({ status: 'error', message: 'The quotation and deposit could not be verified. Please reopen the quotation.' });
            return;
          }
          const doc = quotation.document;
          // Older issued documents had a single field for both types of terms.
          const paymentTerms = doc.paymentTerms ?? doc.terms;
          setPrefill({
            sourceKey: 'quotation:' + quotationId, status: 'ready', bookingId: quotation.bookingId,
            bookingRefSnapshot: quotation.bookingRef, quotationRevision: quotation.revision, acceptedOption: selected, bookingCustomers,
            value: emptyFormValue({
              customer: {
                name: doc.billingName || doc.customerName,
                email: doc.billingEmail || (doc.billingName || doc.billingAddress ? '' : doc.customerEmail),
                phone: '', address: doc.billingAddress || (doc.billingName ? '' : doc.address), postcode: '',
              },
              ...(doc.billingName || doc.billingAddress || doc.billingEmail ? {
                serviceContact: { name: doc.customerName, email: doc.customerEmail, phone: '', address: doc.address, postcode: '' },
              } : {}),
              items: option.items.map((item, index) => ({
                key: 'quoted-' + index, description: item.description, quantity: item.quantity,
                unitPrice: Number(item.unitPence) / 100, lineDiscount: (item.discountPence ?? 0) / 100,
              })),
              depositApplied: depositPence / 100,
              poReference: quotation.bookingRef || '',
              customerNotes: 'Quotation ' + quotation.reference + ' · ' + option.name,
              ...(paymentTerms ? { paymentTerms } : {}),
            }),
          });
        })
        .catch(err => { if (!cancelled) setPrefill({ status: 'error', message: err instanceof ApiError ? err.message : 'Could not load the accepted quotation.' }); });
      return () => { cancelled = true; };
    }
    if (bookingId) {
      setPrefill({ status: 'loading' });
      authFetch<BookingDetail>(`/api/bookings/${bookingId}`)
        .then((b) => {
          if (cancelled) return;
          setPrefill({
            sourceKey: 'booking:' + bookingId,
            status: 'ready',
            bookingId,
            bookingRefSnapshot: b.bookingRef || null,
            value: emptyFormValue({
              customer: {
                name: b.fullName || '',
                email: b.email || '',
                phone: b.phone || '',
                address: b.address || '',
                postcode: b.postcode || '',
              },
              items: [{
                key: 'prefill-1',
                description: b.service || 'Cleaning service',
                quantity: 1,
                unitPrice: b.totalPrice || 0,
                lineDiscount: 0,
              }],
              poReference: b.bookingRef || '',
              serviceDate: b.serviceDate || '',
              depositApplied: b.depositAmount || 0,
            }),
          });
        })
        .catch((err) => { if (!cancelled) setPrefill({ status: 'error', message: err instanceof ApiError ? err.message : 'Could not load the booking to prefill from.' }); });
      return () => { cancelled = true; };
    }
    if (customerId) {
      setPrefill({ status: 'loading' });
      authFetch<CustomerDetail>(`/api/customers/${customerId}`)
        .then((c) => {
          if (cancelled) return;
          setPrefill({
            sourceKey: 'customer:' + customerId,
            status: 'ready',
            bookingId: null,
            bookingRefSnapshot: null,
            value: emptyFormValue({
              customer: { name: c.name, email: c.email, phone: c.phone, address: c.address, postcode: c.postcode },
              billingCustomerId: c.id,
            }),
          });
        })
        .catch((err) => { if (!cancelled) setPrefill({ status: 'error', message: err instanceof ApiError ? err.message : 'Could not load this customer to prefill from.' }); });
    } else {
      setPrefill({ status: 'none' });
    }
    return () => { cancelled = true; };
  }, [quotationId, bookingId, customerId, prefillRetry, navigate]);

  async function handleSubmit(input: InvoiceDraftInput) {
    setSubmitting(true);
    setError(null);
    try {
      const target = quotationId ? quotationUrl({ id: quotationId, invoice: '1' }) : '/api/invoices';
      const created = await authFetch<Pick<InvoiceDetail, 'id'>>(target, {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          ...(quotationId && prefill.status === 'ready' ? {
            quotationRevision: prefill.quotationRevision, acceptedOption: prefill.acceptedOption,
            reviewedOwnerId: prefill.bookingCustomers?.find(c => c.role === 'owner')?.id,
          } : {}),
          bookingId: prefill.status === 'ready' ? prefill.bookingId ?? undefined : undefined,
          bookingRefSnapshot: prefill.status === 'ready' ? prefill.bookingRefSnapshot ?? undefined : undefined,
        }),
      });
      if (recovery) clearInvoiceDraftRecovery(recovery);
      navigate('/invoices/' + created.id, { replace: true });
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create this invoice.');
      setSubmitting(false);
      return false;
    }
  }

  return (
    <div className="px-4 py-6 sm:px-6">
      <Link to="/invoices" className="mb-3 inline-block text-sm text-sky-600 hover:text-sky-700">
        ← Invoices
      </Link>
      <h1 className="mb-4 font-semibold text-xl text-navy-950">New invoice</h1>

      {quotationId && prefill.status === 'ready' && prefill.sourceKey === documentKey && (
        <p className="mb-4 rounded-lg bg-sky-50 p-3 text-sm text-navy-900">Check the billing details. The accepted items, prices and verified deposit must match when you save. This creates a draft only.</p>
      )}
      {prefill.status === 'ready' && prefill.bookingId && prefill.sourceKey === documentKey && (
        <BookingBalancePaymentNotice bookingId={prefill.bookingId} accountId={admin?.id} />
      )}

      {prefill.status === 'loading' && <CardListSkeleton count={1} />}
      {prefill.status === 'error' && <ErrorState message={prefill.message} onRetry={() => setPrefillRetry((attempt) => attempt + 1)} />}
      {((prefill.status === 'none' && !quotationId && !bookingId && !customerId) || (prefill.status === 'ready' && prefill.sourceKey === documentKey)) && (
        <InvoiceItemsForm
          key={(admin?.id || '') + ':' + documentKey}
          recovery={recovery}
          acceptedQuotation={Boolean(quotationId)}
          bookingCustomers={prefill.status === 'ready' ? prefill.bookingCustomers : undefined}
          initial={prefill.status === 'ready' ? prefill.value : emptyFormValue()}
          onSubmit={handleSubmit}
          submitLabel="Save draft"
          submitting={submitting}
          error={error}
        />
      )}
    </div>
  );
}
