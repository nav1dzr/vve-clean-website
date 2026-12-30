import { manualBookingSourceLabel } from '../lib/manualBookingSource';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { authFetch, ApiError } from '../lib/authFetch';
import type { BookingDetail, BalanceUpdateResponse } from '../types/booking';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import { CardListSkeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import StatusControl from '../components/StatusControl';
import BalanceControl from '../components/BalanceControl';
import InternalNotesSection from '../components/InternalNotesSection';
import BookingInvoicesSection from '../components/BookingInvoicesSection';
import QuotationSourceActions from '../components/QuotationSourceActions';
import CompletionReportsSection from '../components/CompletionReportsSection';
import BookingCustomerSection from '../components/BookingCustomerSection';
import BookingJourneyPanel from '../components/BookingJourneyPanel';
import { BookingFollowUp } from '../components/BookingFollowUp';
import {
  appointmentStatusBadge,
  bookingPaymentBadge,
  formatServiceDate,
  formatCurrency,
  formatPreferred,
  formatDateTime,
  telHref,
  whatsappHref,
  mailtoHref,
  copyToClipboard,
} from '../lib/format';

type State =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: BookingDetail };

export default function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  // Keep all forms, confirmations and in-flight callbacks tied to one record.
  return <BookingDetailContent key={id} id={id} />;
}

function BookingDetailContent({ id }: { id: string | undefined }) {
  const location = useLocation();
  const [state, setState] = useState<State>({ status: 'loading' });
  const requestVersion = useRef(0);
  const [copied, setCopied] = useState<'address' | 'ref' | null>(null);
  const [withdrawalStep, setWithdrawalStep] = useState<'idle' | 'confirm' | 'saving'>('idle');
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!id) return;
    const version = ++requestVersion.current;
    setState({ status: 'loading' });
    authFetch<BookingDetail>(`/api/bookings/${id}`)
      .then((data) => {
        if (version === requestVersion.current) setState({ status: 'success', data });
      })
      .catch((err) => {
        if (version !== requestVersion.current) return;
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: 'not-found' });
        } else {
          setState({
            status: 'error',
            message: err instanceof ApiError ? err.message : 'Could not load this booking.',
          });
        }
      });
  }, [id]);

  useEffect(() => {
    load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  function handleStatusUpdated(status: string, updatedAt: string) {
    setState((prev) => (prev.status === 'success' ? { status: 'success', data: { ...prev.data, status, updatedAt } } : prev));
  }

  function handleBalanceUpdated(result: BalanceUpdateResponse) {
    setState((prev) =>
      prev.status === 'success'
        ? {
            status: 'success',
            data: {
              ...prev.data,
              balanceStatus: result.balanceStatus,
              balancePaidAt: result.balancePaidAt,
              balancePaymentMethod: result.balancePaymentMethod,
              updatedAt: result.updatedAt,
            },
          }
        : prev,
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="px-4 py-6 sm:px-6">
        <CardListSkeleton count={1} />
      </div>
    );
  }

  if (state.status === 'not-found') {
    return (
      <div className="px-4 py-6 sm:px-6">
        <EmptyState
          title="Booking not found"
          description="It may have been removed, or the link may be incorrect."
          action={
            <Link to="/bookings" className="text-sm text-sky-600 hover:text-sky-700">
              Back to bookings
            </Link>
          }
        />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="px-4 py-6 sm:px-6">
        <ErrorState message={state.message} onRetry={load} />
      </div>
    );
  }

  const b = state.data;
  const manual = b.attribution.firstSource === 'admin_manual';
  const manualPlan = manual ? b.quoteConfig?.manualPaymentPlan : undefined;
  const explicitPlan = manualPlan === 'after_clean' || manualPlan === 'deposit_after_agreement' ? manualPlan : undefined;
  // A website request also starts in review, before the first agreement is
  // saved. The legacy status picker cannot confirm a customer appointment.
  const workflowManaged = Boolean(b.journeyState || explicitPlan || (!manual && b.awaitingAvailabilityReview));
  const appointment = b.journeyState || (workflowManaged ? 'draft' : b.status);
  const canRecordLoss = !['confirmed', 'scheduled', 'rescheduled', 'in_progress', 'change_pending', 'completed', 'payment_review'].includes(appointment || '');
  const plan = b.paymentPlan || (!b.journeyState ? explicitPlan : undefined);
  const reviewing = appointment === 'draft' || (!workflowManaged && b.awaitingAvailabilityReview);
  const dateLabel = b.serviceDate ? formatServiceDate(b.serviceDate) : formatPreferred(b.preferredDate, b.preferredTime);
  const tel = telHref(b.phone);
  const wa = whatsappHref(b.phone);
  const mail = mailtoHref(b.email);
  const addressLine = [b.address, b.postcode].filter(Boolean).join(', ');
  const enquiryId = manual ? b.quoteConfig?.sourceEnquiryId : undefined;
  const primaryContact = b.savedCustomerId;
  const roles = b.quoteConfig?.bookingContactRoles as Record<string, unknown> | undefined;

  async function handleCopy(kind: 'address' | 'ref', text: string) {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    }
  }

  async function withdrawMeasurementConsent() {
    if (!id || withdrawalStep === 'saving') return;
    setWithdrawalStep('saving');
    setWithdrawalError(null);
    try {
      const result = await authFetch<{ measurement: BookingDetail['measurement'] }>(
        `/api/bookings/${id}?action=measurement-consent`,
        { method: 'POST' },
      );
      setState((previous) => previous.status === 'success'
        ? { status: 'success', data: { ...previous.data, measurement: result.measurement } }
        : previous);
      setWithdrawalStep('idle');
    } catch (error) {
      setWithdrawalError(error instanceof ApiError ? error.message : 'Could not withdraw measurement consent.');
      setWithdrawalStep('confirm');
    }
  }

  return (
    <div className="px-4 py-6 pb-32 sm:px-6 sm:pb-6">
      <Link to="/bookings" className="mb-1 inline-flex min-h-11 items-center text-sm text-sky-600 hover:text-sky-700">
        ← Bookings
      </Link>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate font-semibold text-xl text-navy-950">{b.fullName || 'Name not recorded'}</h1>
          <p className="text-sm text-navy-800">{dateLabel}{b.preferredTime && b.serviceDate ? ` · ${b.preferredTime}` : ''}{b.postcode ? ` · ${b.postcode}` : ''}</p>
          <p className="truncate text-sm text-navy-700">{b.bookingRef || 'Reference not recorded'}</p>
          {b.attribution.firstSource === 'admin_manual' && <p className="text-sm text-navy-700">
            Booking source · {typeof enquiryId === 'string' ? 'Website enquiry' : manualBookingSourceLabel(b.quoteConfig?.manualBookingSource)}
          </p>}
          <p className="truncate text-xs text-navy-500">Internal ID: {b.id}</p>
        </div>
        {reviewing ? (
          <StatusBadge label="Check availability" className="bg-sky-100 text-sky-900" />
        ) : workflowManaged ? (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge {...appointmentStatusBadge(b)} />
            {(plan === 'after_clean' || b.paymentStatus === 'paid') && <StatusBadge {...bookingPaymentBadge(b)} />}
          </div>
        ) : (
          <StatusBadge {...bookingPaymentBadge(b)} />
        )}
      </div>

      {location.state?.reopenedEnquiryDraft && <p role="status" className="mb-4 rounded-lg bg-sky-50 p-3 text-sm">This enquiry already had a booking. You’re viewing the saved record.</p>}

      {b.isTest && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-950">Test record · keep separate from customer work.</p>}

      {reviewing && (
        <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-relaxed text-navy-900">
          <p className="font-semibold">{b.paymentStatus === 'paid' || (b.depositAmount ?? 0) > 0 ? 'Review booking details' : 'Booking details to review — no payment taken'}</p>
          <p className="mt-1">
            Check the cleaning list, total, date and arrival window below. Review the payment arrangement before sending. This record is not a confirmed appointment yet.
          </p>
          {plan && <p className="mt-2 font-medium">{plan === 'after_clean' ? 'No deposit · Payment on the cleaning day' : '£30 deposit · Request after agreeing the job'}</p>}
        </div>
      )}

      <div className="mb-4"><QuotationSourceActions bookingId={b.id} /></div>
      {!b.isTest && <BookingFollowUp bookingId={b.id} canRecordLoss={canRecordLoss} />}

      {!workflowManaged && (
        <Section title="Internal job status">
          <p className="mb-3 text-sm text-navy-700">This older status record does not send a customer confirmation. Use the booking workflow below to agree and confirm an appointment.</p>
          <StatusControl bookingId={b.id} status={b.status} onUpdated={handleStatusUpdated} />
        </Section>
      )}

      {typeof enquiryId === 'string' && <Section title="Enquiry and linked contacts">
        <Link to={'/enquiries?enquiry=' + encodeURIComponent(enquiryId)} className="text-sm font-semibold text-sky-700 underline">Open original enquiry</Link>
        <dl className="mt-3 space-y-2 text-sm">
          {([['Booking contact', primaryContact], ['Tenant', roles?.tenant], ['Payer', roles?.payer], ['Agent', roles?.agent]] as const)
            .filter(([, contact]) => typeof contact === 'string').map(([label, contact]) => (
              <div key={label} className="flex flex-wrap items-baseline gap-x-3"><dt className="font-medium">{label}</dt>
                <dd><Link to={'/customers/' + encodeURIComponent(String(contact))} aria-label={'Open ' + label.toLowerCase() + ' customer record'} className="text-sky-700 underline">{b.linkedContactNames?.[String(contact)] || "Open customer record"}</Link></dd></div>
            ))}
        </dl>
      </Section>}

      <BookingJourneyPanel booking={b} onChanged={load} />

      <Section title="Customer">
        <p className="font-medium text-navy-950">{b.fullName || 'Name not recorded'}</p>
        <p className="text-sm text-navy-700">{b.phone || 'Phone not recorded'}</p>
        <p className="text-sm text-navy-700">{b.email || 'Email not recorded'}</p>
        <p className="text-sm text-navy-700">
          {addressLine || 'Address not recorded'}
          {addressLine && (
            <button
              type="button"
              onClick={() => handleCopy('address', addressLine)}
              className="ml-2 text-sky-600 hover:text-sky-700"
            >
              {copied === 'address' ? 'Copied' : 'Copy'}
            </button>
          )}
        </p>
      </Section>

      <Section title="Service">
        <p className="text-sm text-navy-900">{b.service || 'Service not recorded'}</p>
        <p className="text-sm text-navy-700">{dateLabel}</p>
        {b.quoteConfig ? (
          <details className="mt-2 text-sm text-navy-700"><summary className="cursor-pointer">Technical request details</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-silver-100 p-3 text-xs text-navy-700">
            {JSON.stringify(b.quoteConfig, null, 2)}
          </pre></details>
        ) : (
          <p className="mt-1 text-sm text-navy-500">Itemised quote unavailable</p>
        )}
      </Section>

      {!workflowManaged && <Section title="Internal balance record">
        <BalanceControl
          bookingId={b.id}
          totalPrice={b.totalPrice}
          depositAmount={b.depositAmount}
          balance={b.balance}
          paymentStatus={b.paymentStatus}
          balanceStatus={b.balanceStatus}
          balancePaidAt={b.balancePaidAt}
          balancePaymentMethod={b.balancePaymentMethod}
          onUpdated={handleBalanceUpdated}
        />
      </Section>}

      <BookingCustomerSection bookingId={b.id} savedCustomerId={primaryContact} fullName={b.fullName} email={b.email} phone={b.phone} completed={!b.isTest && appointment === 'completed'} />

      <BookingInvoicesSection bookingId={b.id} />
      {import.meta.env.VITE_COMPLETION_REPORTS_ENABLED === 'true' && <CompletionReportsSection bookingId={b.id} />}

      <Section title="Customer notes">
        <p className="whitespace-pre-wrap text-sm text-navy-700">{b.notes || 'No notes recorded'}</p>
      </Section>

      <InternalNotesSection bookingId={b.id} />

      <Section title="Attribution & source">
        <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
          <dt className="text-navy-700">Source</dt>
          <dd className="text-right text-navy-950">{b.attribution.lastSource || 'Not recorded'}</dd>
          <dt className="text-navy-700">Landing page</dt>
          <dd className="truncate text-right text-navy-950">{b.attribution.landingPage || 'Not recorded'}</dd>
          <dt className="text-navy-700">Offer code</dt>
          <dd className="text-right text-navy-950">{b.attribution.offerCode || 'None'}</dd>
          {b.attribution.offerCode === 'LEAFLET20' && b.attribution.discountAmount != null && b.attribution.discountAmount > 0 && <>
            <dt className="text-navy-700">Website estimate before discount</dt>
            <dd className="text-right text-navy-950">{formatCurrency(b.attribution.standardTotal)}</dd>
            <dt className="text-navy-700">Leaflet discount</dt>
            <dd className="text-right text-navy-950">−{formatCurrency(b.attribution.discountAmount)}</dd>
            <dt className="text-navy-700">Website estimate after discount</dt>
            <dd className="text-right text-navy-950">{formatCurrency(b.attribution.finalTotalAfterDiscount)}</dd>
          </>}
        </dl>
      </Section>

      <Section title="Advertising measurement">
        {b.measurement.consentWithdrawnAt ? (
          <p className="text-sm text-navy-700">
            Consent withdrawn {formatDateTime(b.measurement.consentWithdrawnAt)}. Advertising reporting is disabled for this booking. Identifiers in reporting records were removed and unsent events were suppressed. Original request source details remain on this booking.
          </p>
        ) : b.measurement.advertisingConsent ? (
          <div className="space-y-3">
            <p className="text-sm text-navy-700">Advertising measurement consent is currently recorded for this booking.</p>
            {withdrawalStep !== 'idle' ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-900">Confirm the customer has asked to withdraw advertising measurement consent. This disables advertising reporting, removes identifiers from reporting records and suppresses unsent events. Original request source details will remain on this booking.</p>
                {withdrawalError && <p role="alert" className="mt-2 text-sm text-red-800">{withdrawalError}</p>}
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={withdrawalStep === 'saving'} onClick={withdrawMeasurementConsent} className="min-h-11 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
                    {withdrawalStep === 'saving' ? 'Withdrawing…' : 'Confirm withdrawal'}
                  </button>
                  <button type="button" disabled={withdrawalStep === 'saving'} onClick={() => { setWithdrawalStep('idle'); setWithdrawalError(null); }} className="min-h-11 rounded-lg border border-silver-300 px-4 text-sm font-medium text-navy-900 disabled:opacity-60">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setWithdrawalStep('confirm')} className="min-h-11 rounded-lg border border-red-300 px-4 text-sm font-medium text-red-800">
                Withdraw measurement consent
              </button>
            )}
          </div>
        ) : (
          <p className="text-sm text-navy-700">Advertising measurement consent was not granted for this booking.</p>
        )}
      </Section>

      <Section title="Stripe reference">
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="shrink-0 text-navy-700">Session</dt>
            <dd className="truncate text-navy-950">{b.stripe.sessionId || 'Not recorded'}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="shrink-0 text-navy-700">Payment intent</dt>
            <dd className="truncate text-navy-950">{b.stripe.paymentIntentId || 'Not recorded'}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Notifications sent">
        <ul className="flex flex-wrap gap-2 text-xs">
          <NotificationPill label="Customer email" sent={b.notifications.emailCustomerSent} />
          <NotificationPill label="Business email" sent={b.notifications.emailBusinessSent} />
          <NotificationPill label="Telegram" sent={b.notifications.telegramSent} />
          <NotificationPill label="Sheets" sent={b.notifications.sheetsSent} />
        </ul>
      </Section>

      <Section title="Timestamps">
        <p className="text-sm text-navy-700">Created: {formatDateTime(b.createdAt)}</p>
        <p className="text-sm text-navy-700">Updated: {formatDateTime(b.updatedAt)}</p>
      </Section>

      {b.bookingRef && (
        <button
          type="button"
          onClick={() => handleCopy('ref', b.bookingRef as string)}
          className="mb-4 min-h-11 w-full rounded-lg border border-silver-300 text-sm font-medium text-navy-900"
        >
          {copied === 'ref' ? 'Reference copied' : 'Copy booking reference'}
        </button>
      )}

      <div className="fixed inset-x-0 bottom-16 z-10 flex gap-2 border-t border-silver-300 bg-white p-3 sm:static sm:inset-auto sm:z-auto sm:mt-2 sm:border-0 sm:bg-transparent sm:p-0">
        <ActionLink href={tel} label="Call" />
        <ActionLink href={wa} label="WhatsApp" external />
        <ActionLink href={mail} label="Email" />
      </div>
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

function NotificationPill({ label, sent }: { label: string; sent: boolean | null }) {
  const className =
    sent === true ? 'bg-green-100 text-green-800' : sent === false ? 'bg-silver-200 text-navy-700' : 'bg-silver-200 text-navy-500';
  const text = sent === true ? `${label} sent` : sent === false ? `${label} not sent` : `${label} unknown`;
  return <li className={`rounded-full px-2.5 py-1 ${className}`}>{text}</li>;
}

function ActionLink({ href, label, external }: { href: string | null; label: string; external?: boolean }) {
  if (!href) {
    return (
      <span className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-silver-200 px-3 text-sm font-medium text-navy-500">
        {label} unavailable
      </span>
    );
  }
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
      className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-navy-950 px-3 text-sm font-semibold text-white transition-colors hover:bg-navy-900"
    >
      {label}
    </a>
  );
}
