import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { authFetch } from '../lib/authFetch';
import { formatServiceDate } from '../lib/format';

const followUpLabels = {
  customerRequest: 'Check customer request',
  expiring: 'Deposit hold ends soon',
  unsent: 'Agreement not sent',
  checkTerms: 'Check agreement terms',
  waiting: 'Awaiting deposit',
  noDeposit: 'No deposit required',
  expired: 'Hold expired',
  pastDate: 'Date passed without confirmation',
};

const guidance = {
  customerRequest: 'Read the customer’s request before taking action.',
  expiring: 'Check for payment and any previous reminder.',
  waiting: 'Check the payment record before contacting the customer.',
  expired: 'Check availability again. The old hold has ended.',
  noDeposit: 'Review the agreement. Do not request a deposit.',
  checkTerms: 'Review payment terms before taking action.',
  pastDate: 'Check what happened. Leave the outcome open if unsure.',
  unsent: 'Check availability and agree the details.',
};

type FollowUp = {
  id: string;
  reference: string | null;
  kind: keyof typeof followUpLabels;
  deadline: string | null;
  received: string | null;
  serviceDate: string | null;
  firstReplyAt?: string | null;
};

type FollowUps = { items: FollowUp[]; truncated: boolean; asOf: string };

interface AttentionSummary {
  today: string;
  recentJobsFrom: string;
  yesterday: string;
  emailQueueEnabled: boolean;
  counts: Record<string, number | null>;
  followUps?: FollowUps | null;
}

interface Item { key: string; label: (n: number) => string; href: string; urgent?: boolean }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const ukTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

function when(iso: string | null) {
  return iso && Number.isFinite(Date.parse(iso)) ? ukTime.format(new Date(iso)) : '';
}

function AgreementList({ queue, reload }: { queue: FollowUps; reload: () => void }) {
  const { items, truncated } = queue;
  const count = (...types: FollowUp['kind'][]) => items.filter(item => types.includes(item.kind)).length;
  const urgent = count('expiring', 'customerRequest');
  const parts = [
    [count('customerRequest', 'checkTerms'), 'to check'],
    [count('expiring'), 'expiring within 6 hours'],
    [count('unsent'), 'unsent'],
    [count('waiting'), 'awaiting deposit'],
    [count('noDeposit'), 'without a deposit'],
    [count('expired', 'pastDate'), 'expired or past date'],
  ].filter(([n]) => n).map(([n, label]) => `${n} ${label}`);
  return (
    <details className={`mb-2 rounded-lg border ${urgent ? 'border-amber-300 bg-amber-50' : 'border-silver-300'}`}>
      <summary className="min-h-11 cursor-pointer px-3 py-2 text-sm font-semibold text-navy-950">
        {plural(items.length, 'booking to follow up', 'bookings to follow up')}
        <span className="mt-1 block text-xs font-normal text-navy-700">{parts.join(' · ')}</span>
      </summary>
      <div className="rounded-b-lg bg-white px-3 pb-2 text-sm text-navy-700">
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
          <span>Checked {when(queue.asOf)} London time</span>
          <button type="button" className="min-h-11 font-semibold text-sky-700 underline" onClick={reload}>Refresh list</button>
        </div>
        <p className="mb-2 font-medium text-navy-950">Check the last conversation before following up. This list sends no reminders.</p>
        {truncated && <p role="status">Only the most recent 200 open requests were checked. <Link to="/bookings?status=new&paymentStatus=pending_payment" className="underline">See all open requests</Link></p>}
        <ul className="divide-y divide-silver-300">
          {items.map(item => {
            const pending = ['expiring', 'waiting'].includes(item.kind);
            const time = when(pending || item.kind === 'expired' ? item.deadline : item.received);
            return (
              <li key={item.id}>
                <Link to={`/bookings/${item.id}`} className="block min-h-11 py-3 focus-visible:ring-2 focus-visible:ring-sky-400">
                  <span className="flex flex-wrap items-center justify-between gap-x-3">
                    <span className="font-semibold text-navy-950">{followUpLabels[item.kind]}</span>
                    <span className="font-medium text-sky-700 underline">{item.reference || 'Open booking'}</span>
                  </span>
                  <span className="mt-1 block text-xs">
                    {[
                      time && `${pending ? 'Expires' : item.kind === 'expired' ? 'Expired' : 'Received'} ${time}`,
                      item.serviceDate && `Visit requested for ${formatServiceDate(item.serviceDate)}`,
                      item.firstReplyAt && `First reply ${when(item.firstReplyAt)}`,
                    ].filter(Boolean).join(' · ')}
                  </span>
                  <span className="mt-1 block text-sm">{guidance[item.kind]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="py-1 text-xs">Past requests are shown for 30 days. Check availability and payment before offering a new time.</p>
      </div>
    </details>
  );
}

// The owner's next jobs, most time-sensitive first. Each line is a link to
// the place where it is dealt with. Nothing here changes any record.
export default function NeedsAttention() {
  const [summary, setSummary] = useState<AttentionSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const version = useRef(0);

  const load = useCallback(() => {
    const current = ++version.current;
    setFailed(false);
    authFetch<AttentionSummary>('/api/dashboard-summary?view=attention')
      .then((data) => {
        if (current !== version.current) return;
        // Anything other than the expected shape is treated as unavailable.
        if (data && typeof data === 'object' && data.counts && typeof data.counts === 'object') setSummary(data);
        else setFailed(true);
      })
      .catch(() => { if (current === version.current) setFailed(true); });
  }, []);

  useEffect(() => {
    load();
    return () => { version.current += 1; };
  }, [load]);

  if (failed) {
    return (
      <section className="mb-6 rounded-xl border border-silver-300 bg-white p-4 text-sm text-navy-700" aria-label="Needs attention">
        <p>Could not load your to-do list. Your bookings below are unaffected.</p>
        <button type="button" onClick={load} className="mt-2 min-h-11 rounded-lg border border-silver-300 px-3 font-semibold text-navy-900">Reload to-do list</button>
      </section>
    );
  }
  if (!summary) return null;

  const items: Item[] = [
    { key: 'emailsNeedingAttention', label: (n) => `${plural(n, 'invoice email needs', 'invoice emails need')} your decision`, href: '/invoices', urgent: true },
    { key: 'newEnquiries', label: (n) => `${plural(n, 'new enquiry', 'new enquiries')} to answer`, href: '/enquiries' },
    { key: 'requestsToReview', label: (n) => `${plural(n, 'booking request', 'booking requests')} to review and agree`, href: '/bookings?status=new&paymentStatus=pending_payment' },
    { key: 'depositsAwaited', label: (n) => `${plural(n, 'booking is', 'bookings are')} waiting for a deposit`, href: '/bookings?status=new&paymentStatus=pending_payment' },
    { key: 'jobsToComplete', label: (n) => `${plural(n, 'recent job', 'recent jobs')} not marked completed`, href: `/bookings?dateFrom=${summary.recentJobsFrom}&dateTo=${summary.yesterday}&sort=service_date` },
    { key: 'invoicesNotEmailed', label: (n) => `${plural(n, 'invoice', 'invoices')} issued but not emailed`, href: '/invoices?delivery=unsent' },
    { key: 'invoicesOverdue', label: (n) => `${plural(n, 'invoice is', 'invoices are')} overdue`, href: '/invoices?overdue=1', urgent: true },
  ];
  // Keep the original links when an older API is still serving the dashboard.
  const visible = items.filter(item => summary.followUps === undefined || !['requestsToReview', 'depositsAwaited'].includes(item.key));
  const active = visible.filter((item) => (summary.counts[item.key] ?? 0) > 0);
  const unavailable = visible.filter((item) => summary.counts[item.key] === null && (item.key !== 'emailsNeedingAttention' || summary.emailQueueEnabled));
  const hasFollowUps = summary.followUps && (summary.followUps.items.length > 0 || summary.followUps.truncated);
  const scheduled = summary.counts.emailsScheduled ?? 0;
  const unpaid = summary.counts.invoicesUnpaid;

  return (
    <section className="mb-6 rounded-xl border border-silver-300 bg-white p-4" aria-labelledby="needs-attention-heading">
      <h2 id="needs-attention-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-500">Needs attention</h2>
      {summary.followUps === null ? (
        <p role="status" className="mb-2 text-sm text-navy-700">Booking follow-ups could not be checked. <button type="button" onClick={load} className="min-h-11 text-sky-700 underline">Retry follow-ups</button></p>
      ) : hasFollowUps && summary.followUps ? (
        <AgreementList queue={summary.followUps} reload={load} />
      ) : active.length === 0 && unavailable.length === 0 && <p className="text-sm text-navy-700">Nothing is waiting for you right now.</p>}
      {active.length > 0 && (
        <ul className="space-y-2">
          {active.map((item) => (
            <li key={item.key}>
              <Link to={item.href} className={`flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${item.urgent ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-silver-300 text-navy-950 hover:bg-silver-100'}`}>
                <span>{item.label(summary.counts[item.key] as number)}</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {unavailable.length > 0 && (
        <p className="mt-2 text-xs text-navy-600">{unavailable.length === 1 ? 'One check' : `${unavailable.length} checks`} could not be loaded just now, so this list may be incomplete.</p>
      )}
      <p className="mt-3 text-sm text-navy-700">
        {typeof unpaid === 'number' && <Link to="/invoices?paymentStatus=unpaid&documentStatus=issued" className="text-sky-700 underline">{plural(unpaid, 'invoice', 'invoices')} awaiting payment</Link>}
        {typeof unpaid === 'number' && scheduled > 0 && ' · '}
        {scheduled > 0 && <Link to="/invoices" className="text-sky-700 underline">{plural(scheduled, 'email', 'emails')} scheduled</Link>}
      </p>
    </section>
  );
}
