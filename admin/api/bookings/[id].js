import { verifyAdminRequest } from '../_lib/adminAuth.js';
import { corsHeaders } from '../_lib/cors.js';
import { getServiceClient } from '../_lib/supabaseAdmin.js';
import { DETAIL_SELECT, toDetail, toNote, BOOKING_STATUS_VALUES, journeyPaymentPlan, hasExplicitManualWorkflow } from '../_lib/bookingFields.js';
import { isValidUuid, validateNote } from '../_lib/normalise.js';
import { extractIdParam } from '../_lib/routeParams.js';
import { readJsonBody } from '../_lib/body.js';
import { handleBookingJourney } from '../_lib/bookingJourneyAction.js';
import { handleBookingFollowUp } from '../_lib/bookingFollowUp.js';
import { bookingReadiness, isBookingWorker } from '../_lib/bookingReadiness.js';

export const config = { api: { bodyParser: false } };

function safeOperationalCode(error, fallback = 'database_error') {
  const code = String(error?.code ?? '')
    .replace(/[^A-Za-z0-9_.:-]/g, '')
    .slice(0, 40);
  return code || fallback;
}

// GET   /api/bookings/:id               — booking detail by internal UUID
//       only (never the human booking_ref, which is guessable —
//       ADMIN_CRM_PLAN.md §4). Returns the explicit DETAIL_SELECT column
//       list, which excludes confirmation_token entirely.
// PATCH /api/bookings/:id?action=status — updates ONLY bookings.status and
//       updated_at (see handleStatus below). Dispatched via a `?action=`
//       query-string parameter rather than a `/status` path segment or a
//       bracket catch-all — folded in from the former, separate
//       admin/api/bookings/[id]/status.js specifically to free a function
//       slot for admin/api/customers/[id].js's fix for the confirmed
//       ellipsis-catch-all Vercel bug (see admin/INVOICES_SETUP.md's
//       "Vercel function count" section for the full history of that bug).
// GET|POST /api/bookings/:id?action=notes — internal-notes list/append,
//       folded in from the former admin/api/bookings/[id]/notes.js the
//       same way (same documented precedent) to free the function slot
//       needed by admin/api/catalogue.js — the admin Vercel project is
//       hard-capped at 12 serverless functions, so every new route file
//       must be paid for by folding an existing one.
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  const headers = { ...corsHeaders(origin), 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    return res.end();
  }

  // Method-vs-action validation happens before auth, matching each of the
  // two routes' original, separate-file behaviour exactly (an
  // unauthenticated caller sending the wrong method still gets 405, not
  // 401) — this only needs req.method/req.url, not a verified admin.
  const action = new URL(req.url, 'https://x').searchParams.get('action');
  if (action === 'readiness') {
    if (req.method !== 'POST' || !isBookingWorker(req)) {
      res.writeHead(401, headers);
      return res.end(JSON.stringify({ error: 'Unauthorised' }));
    }
    try {
      const body = await readJsonBody(req);
      const readiness = await bookingReadiness({ notify: body.notify === true });
      res.writeHead(200, headers);
      return res.end(JSON.stringify(readiness));
    } catch {
      res.writeHead(503, headers);
      return res.end(JSON.stringify({ error: 'Readiness check unavailable' }));
    }
  }
  if (action === 'journey') return handleBookingJourney(req, res, headers);
  if (action === 'status') return handleStatus(req, res, headers);
  if (action === 'notes') return handleNotes(req, res, headers);
  if (action === 'measurement-consent') return handleMeasurementConsentWithdrawal(req, res, headers);
  if (req.method !== 'GET' && !(action === 'follow-up' && req.method === 'POST')) {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }

  const id = extractIdParam(req);
  if (!isValidUuid(id)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'Invalid booking id' }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  if (action === 'follow-up') return handleBookingFollowUp(req, res, headers, supabase, id, auth.admin.id);

  try {
    const { data, error } = await supabase
      .from('bookings')
      .select(DETAIL_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('[admin/api] booking detail query failed — code:', safeOperationalCode(error));
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Failed to load booking' }));
    }

    if (!data) {
      res.writeHead(404, headers);
      return res.end(JSON.stringify({ error: 'Booking not found' }));
    }

    const detail = toDetail(data);
    // Read the owner of status/payment changes for every booking, including
    // paid/completed rows. Otherwise the UI exposes legacy controls which the
    // write endpoints correctly reject for a managed booking.
    const { data: journey, error: journeyError } = await supabase
      .from('booking_journeys').select('state,snapshot,previous_snapshot,draft').eq('booking_id', id).maybeSingle();
    if (journeyError && !['42P01', 'PGRST205'].includes(journeyError.code)) {
      res.writeHead(503, headers);
      return res.end(JSON.stringify({ error: 'Could not check the booking agreement. Please retry.' }));
    }
    if (journey?.state) {
      detail.journeyState = journey.state;
      detail.paymentPlan = journeyPaymentPlan(journey);
      detail.awaitingAvailabilityReview = journey.state === 'draft';
    }
    if (isValidUuid(detail.quoteConfig?.sourceEnquiryId)) {
      const roles = detail.quoteConfig.bookingContactRoles;
      const contactIds = [...new Set([
        detail.quoteConfig.manualCustomerId, roles?.tenant, roles?.payer, roles?.agent,
      ].filter(isValidUuid))];
      if (contactIds.length) {
        const { data: contacts, error: contactError } = await supabase.from('customers')
          .select('id,name').in('id', contactIds);
        if (!contactError) detail.linkedContactNames = Object.fromEntries(
          (contacts || []).map(({ id: contactId, name }) => [contactId, name]),
        );
      }
    }
    res.writeHead(200, headers);
    res.end(JSON.stringify(detail));
  } catch {
    console.error('[admin/api] booking detail unexpected error');
    res.writeHead(500, headers);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}

// POST /api/bookings/:id?action=measurement-consent — an authorised operator
// can honour a customer's advertising-measurement withdrawal. The browser
// never receives service-role credentials; the restricted database RPC clears
// measurement match/attribution data and suppresses anything not yet sent.
async function handleMeasurementConsentWithdrawal(req, res, headers) {
  if (req.method !== 'POST') {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }

  const bookingId = extractIdParam(req);
  if (!isValidUuid(bookingId)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'Invalid booking id' }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  try {
    const { data, error } = await supabase.rpc('withdraw_booking_measurement_consent', {
      p_booking_id: bookingId,
    });
    if (error) {
      const code = safeOperationalCode(error);
      console.error('[admin/api] measurement consent withdrawal failed:', code || 'database_error');
      res.writeHead(error.code === 'P0002' ? 404 : 503, headers);
      return res.end(JSON.stringify({
        error: error.code === 'P0002'
          ? 'Booking not found'
          : 'Could not withdraw measurement consent. Please retry.',
      }));
    }
    if (typeof data !== 'string' || !Number.isFinite(Date.parse(data))) {
      console.error('[admin/api] measurement consent withdrawal failed: invalid_rpc_result');
      res.writeHead(503, headers);
      return res.end(JSON.stringify({ error: 'Could not withdraw measurement consent. Please retry.' }));
    }
    res.writeHead(200, headers);
    return res.end(JSON.stringify({
      measurement: { advertisingConsent: false, consentWithdrawnAt: data },
    }));
  } catch {
    console.error('[admin/api] measurement consent withdrawal failed: unexpected_error');
    res.writeHead(503, headers);
    return res.end(JSON.stringify({ error: 'Could not withdraw measurement consent. Please retry.' }));
  }
}

// PATCH /api/bookings/:id?action=status — updates ONLY bookings.status and
// updated_at. Never touches payment_status, never calls Stripe, never
// issues a refund, never sends a customer notification, never alters any
// date field (ADMIN_CRM_PLAN.md Phase 3 spec). No transition-graph
// validation beyond the whitelist itself — version one deliberately allows
// any whitelisted status to follow any other, since a real cancellation/
// reschedule/reopen workflow doesn't fit a strict linear state machine.
async function handleStatus(req, res, headers) {
  if (req.method !== 'PATCH') {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }

  const bookingId = extractIdParam(req);
  if (!isValidUuid(bookingId)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'Invalid booking id' }));
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: err.message || 'Invalid request body' }));
  }

  if (!BOOKING_STATUS_VALUES.includes(body.status)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: `status must be one of: ${BOOKING_STATUS_VALUES.join(', ')}` }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  try {
    const { data: managed, error: journeyError } = await supabase.from('booking_journeys').select('booking_id,state').eq('booking_id', bookingId).maybeSingle();
    if (journeyError && !['42P01','PGRST205'].includes(journeyError.code)) {
      res.writeHead(503, headers);
      return res.end(JSON.stringify({ error: 'Could not check the booking agreement. Please retry.' }));
    }
    if (managed?.booking_id) {
      res.writeHead(409, headers);
      return res.end(JSON.stringify({ error: 'Use Arrange and confirm this booking to change this managed booking and keep customer messages and payments consistent.' }));
    }
    const { data: booking, error: bookingError } = await supabase.from('bookings')
      .select('first_source,request_key,quote_config').eq('id', bookingId).maybeSingle();
    if (bookingError) {
      res.writeHead(503, headers);
      return res.end(JSON.stringify({ error: 'Could not check the booking workflow. Please retry.' }));
    }
    if (!booking) {
      res.writeHead(404, headers);
      return res.end(JSON.stringify({ error: 'Booking not found' }));
    }
    if (hasExplicitManualWorkflow(booking)) {
      res.writeHead(409, headers);
      return res.end(JSON.stringify({ error: 'Use Arrange and confirm this booking to change this managed booking and keep customer messages and payments consistent.' }));
    }
    const { data, error } = await supabase
      .from('bookings')
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq('id', bookingId)
      .select('id, status, updated_at')
      .maybeSingle();

    if (error) {
      console.error('[admin/api] status update failed — code:', safeOperationalCode(error));
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Failed to update status' }));
    }

    if (!data) {
      res.writeHead(404, headers);
      return res.end(JSON.stringify({ error: 'Booking not found' }));
    }

    console.log('[admin/api] status updated | status:', body.status);

    res.writeHead(200, headers);
    res.end(JSON.stringify({ id: data.id, status: data.status, updatedAt: data.updated_at }));
  } catch {
    console.error('[admin/api] status unexpected error');
    res.writeHead(500, headers);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}

const NOTE_SELECT = 'id, note, created_at, author:admin_users(id, display_name)';

// GET  /api/bookings/:id?action=notes — list, newest first.
// POST /api/bookings/:id?action=notes — append a note. Append-only: there
// is no PATCH/DELETE route for this table in version one
// (ADMIN_CRM_PLAN.md 20).
//
// Ported unchanged in behaviour from the former
// admin/api/bookings/[id]/notes.js (folded in to free a Vercel function
// slot — see the file header) — the only mechanical difference is the
// booking id now comes from the last path segment (extractIdParam depth
// 0) instead of the second-to-last, because `/notes` is no longer a path
// segment but the `?action=notes` query parameter.
//
// The author is always the authenticated caller's own admin id
// (auth.admin.id) — a browser-supplied author id in the request body is
// never read or trusted.
async function handleNotes(req, res, headers) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }

  const bookingId = extractIdParam(req);
  if (!isValidUuid(bookingId)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'Invalid booking id' }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  try {
    const { data: booking, error: bookingErr } = await supabase
      .from('bookings')
      .select('id')
      .eq('id', bookingId)
      .maybeSingle();

    if (bookingErr) {
      console.error('[admin/api] notes: booking lookup failed — code:', safeOperationalCode(bookingErr));
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Failed to load booking' }));
    }

    if (!booking) {
      res.writeHead(404, headers);
      return res.end(JSON.stringify({ error: 'Booking not found' }));
    }

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('internal_notes')
        .select(NOTE_SELECT)
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[admin/api] notes list failed — code:', safeOperationalCode(error));
        res.writeHead(500, headers);
        return res.end(JSON.stringify({ error: 'Failed to load notes' }));
      }

      res.writeHead(200, headers);
      return res.end(JSON.stringify({ notes: (data || []).map(toNote) }));
    }

    // POST
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      res.writeHead(400, headers);
      return res.end(JSON.stringify({ error: err.message || 'Invalid request body' }));
    }

    const validated = validateNote(body.note);
    if (!validated.ok) {
      res.writeHead(400, headers);
      return res.end(JSON.stringify({ error: validated.error }));
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('internal_notes')
      .insert({
        booking_id: bookingId,
        author_admin_id: auth.admin.id,
        note: validated.value,
      })
      .select(NOTE_SELECT)
      .single();

    if (insertErr) {
      console.error('[admin/api] note insert failed — code:', safeOperationalCode(insertErr));
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Failed to save note' }));
    }

    console.log('[admin/api] note added');

    res.writeHead(201, headers);
    res.end(JSON.stringify(toNote(inserted)));
  } catch {
    console.error('[admin/api] notes unexpected error');
    res.writeHead(500, headers);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}
