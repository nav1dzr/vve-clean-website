// "Needs attention" counts for the Home page: the handful of things the
// owner should act on next. Read-only. Every count is independent: one that
// cannot be read is reported as null (shown as unavailable), never as zero,
// and never stops the others from loading.
import { invoiceEmailQueueEnabled } from './invoiceEmailOutbox.js';
import { DEPOSIT_PLAN } from './bookingDeposit.js';

const RECENT_JOB_DAYS = 30;
const REVIEW_SCAN_LIMIT = 200;

function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function count(query) {
  try {
    const { count: total, error } = await query;
    return error ? null : (total ?? 0);
  } catch {
    return null;
  }
}

// An owner-facing warning only. The agreed hold and reminder rules are unchanged.
const SOON_MS = 6 * 60 * 60 * 1000;
function followUpKind(row, journey, today, now) {
  const state = journey?.state;
  if (state && !['draft', 'offered', 'expired'].includes(state)) return null;
  if (journey?.paid_pence > 0 || journey?.refunded_pence > 0) return null;
  if (journey?.request_kind) return 'customerRequest';
  if (row.lost) return null;
  const plan = !state ? row.manual_plan : state === 'draft' ? journey.draft_plan || row.manual_plan : journey.payment_plan;
  if (plan === 'after_clean') return 'noDeposit';
  const deadline = Date.parse(journey?.hold_until);
  // An expired hold stays "new" on the underlying booking. Don't chase
  // deposits for those, even if the expiry worker hasn't updated state yet.
  if (state === 'expired' || (state === 'offered' && deadline <= now)) return 'expired';
  if (row.service_date && row.service_date < today) return 'pastDate';
  if (!state || state === 'draft') return 'unsent';
  if (journey.payment_plan !== DEPOSIT_PLAN || !Number.isFinite(deadline)) return 'checkTerms';
  return deadline - now <= SOON_MS ? 'expiring' : 'waiting';
}

// Keep this list limited to the same open requests that staff can see.
// Return only internal IDs, booking references and dates. Never transfer
// agreement snapshots, private payment links or customer messages to Home.
async function bookingFollowUps(supabase, today, now) {
  try {
    const { data, error } = await supabase.from('booking_follow_up_candidates')
      .select('id,booking_ref,service_date,created_at,manual_plan,first_reply_at,lost')
      .eq('payment_status', 'pending_payment').eq('deposit_amount', 0).eq('status', 'new')
      .order('created_at', { ascending: false }).limit(REVIEW_SCAN_LIMIT + 1);
    if (error) return null;
    const rows = (data || []).slice(0, REVIEW_SCAN_LIMIT);
    const byId = new Map();
    // Keep PostgREST request URLs short even with UUIDs.
    for (let i = 0; i < rows.length; i += 50) {
      const ids = rows.slice(i, i + 50).map(row => row.id);
      const journeys = await supabase.from('booking_journeys')
        .select('booking_id,state,hold_until,paid_pence,refunded_pence,request_kind:customer_request->>kind,payment_plan:snapshot->>paymentPlan,draft_plan:draft->>paymentPlan')
        .in('booking_id', ids);
      if (journeys.error) return null;
      for (const j of journeys.data || []) byId.set(j.booking_id, j);
    }
    const cutoff = shiftDate(today, -RECENT_JOB_DAYS);
    const priorities = ['customerRequest', 'expiring', 'unsent', 'noDeposit', 'checkTerms', 'waiting', 'expired', 'pastDate'];
    const items = [];
    for (const row of rows) {
      const journey = byId.get(row.id);
      const kind = followUpKind(row, journey, today, now);
      if (!kind) continue;
      if (['expired', 'pastDate', 'unsent', 'noDeposit'].includes(kind) &&
          (row.service_date || row.created_at?.slice(0, 10)) < cutoff) continue;
      items.push({
        id: row.id, reference: row.booking_ref || null, kind,
        serviceDate: row.service_date || null, received: row.created_at || null,
        deadline: journey?.hold_until || null,
        firstReplyAt: row.first_reply_at || null,
      });
    }
    const date = item => item.kind === 'waiting' || item.kind === 'expiring' ? item.deadline : item.received;
    items.sort((a, b) => priorities.indexOf(a.kind) - priorities.indexOf(b.kind)
      || (Date.parse(date(a)) - Date.parse(date(b))) * (a.kind === 'expired' || a.kind === 'pastDate' ? -1 : 1));
    return { items, truncated: data.length > REVIEW_SCAN_LIMIT, asOf: new Date(now).toISOString() };
  } catch {
    return null;
  }
}

export async function attentionSummary(supabase, today, now = Date.now()) {
  const head = { count: 'exact', head: true };
  const liveInvoices = () => supabase.from('invoices').select('id', head)
    .eq('document_status', 'issued').is('superseded_by_invoice_id', null);
  const queueOn = invoiceEmailQueueEnabled();

  const [
    newEnquiries, followUps, jobsToComplete,
    invoicesNotEmailed, invoicesOverdue, invoicesUnpaid, emailsNeedingAttention, emailsScheduled,
  ] = await Promise.all([
    count(supabase.from('contact_enquiries').select('id', head).eq('status', 'new')),
    bookingFollowUps(supabase, today, now),
    count(supabase.from('bookings').select('id', head)
      .gte('service_date', shiftDate(today, -RECENT_JOB_DAYS)).lt('service_date', today)
      .eq('measurement_is_test', false)
      .in('status', ['confirmed', 'scheduled', 'in_progress', 'rescheduled'])),
    count(liveInvoices().neq('payment_status', 'paid').is('sent_at', null)),
    count(liveInvoices().gt('amount_due', 0).lt('due_date', today)),
    count(liveInvoices().gt('amount_due', 0)),
    queueOn ? count(supabase.from('invoice_email_outbox').select('id', head).in('status', ['held', 'uncertain'])) : null,
    queueOn ? count(supabase.from('invoice_email_outbox').select('id', head).eq('status', 'scheduled')) : null,
  ]);

  return {
    today,
    recentJobsFrom: shiftDate(today, -RECENT_JOB_DAYS),
    yesterday: shiftDate(today, -1),
    emailQueueEnabled: queueOn,
    followUps,
    counts: {
      newEnquiries,
      requestsToReview: followUps?.items.filter(item => item.kind === 'unsent').length ?? null,
      depositsAwaited: followUps?.items.filter(item => ['expiring', 'waiting'].includes(item.kind)).length ?? null,
      jobsToComplete,
      invoicesNotEmailed, invoicesOverdue, invoicesUnpaid, emailsNeedingAttention, emailsScheduled,
    },
  };
}
