import { verifyAdminRequest } from '../_lib/adminAuth.js';
import { previewIsolation } from '../_lib/previewIsolation.js';
import {
  invoiceEmailQueueEnabled, isInvoiceEmailWorker, processDueInvoiceEmails, processOwnerInvoiceTest, listOpenInvoiceEmails,
} from '../_lib/invoiceEmailOutbox.js';
import { corsHeaders } from '../_lib/cors.js';
import { getServiceClient } from '../_lib/supabaseAdmin.js';
import { readJsonBody } from '../_lib/body.js';
import {
  INVOICE_CARD_SELECT, toInvoiceCard, toInvoiceDetail,
  INVOICE_DOCUMENT_STATUS_VALUES, INVOICE_PAYMENT_STATUS_VALUES, INVOICE_SORT_VALUES,
} from '../_lib/invoiceFields.js';
import { sanitiseFreeTextFilter, isValidDateString, isValidUuid } from '../_lib/normalise.js';
import { createDraftInvoice } from '../_lib/invoiceLifecycle.js';

export const config = { api: { bodyParser: false } };

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const MAX_BODY_BYTES = 64 * 1024; // an editor payload with many line items is larger than a typical 8KB request

function parsePositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Mirrors admin/api/bookings/index.js's buildQuery pattern exactly — every
// filter/sort value is validated against a fixed whitelist before this is
// ever called; free-text search is passed through Supabase's parameterised
// .or()/.ilike(), never string-concatenated SQL.
function buildQuery(supabase, filters) {
  let query = supabase.from('invoices').select(INVOICE_CARD_SELECT, { count: 'exact' });

  if (filters.documentStatus) query = query.eq('document_status', filters.documentStatus);
  if (filters.paymentStatus) query = query.eq('payment_status', filters.paymentStatus);
  // Quick filters used by the Home "Needs attention" links. Both ignore
  // invoices replaced by a revision, which are no longer owed.
  if (filters.delivery === 'unsent') {
    query = query.eq('document_status', 'issued').neq('payment_status', 'paid')
      .is('superseded_by_invoice_id', null).is('sent_at', null);
  }
  if (filters.overdue) {
    query = query.eq('document_status', 'issued').gt('amount_due', 0)
      .is('superseded_by_invoice_id', null).lt('due_date', filters.overdue);
  }
  if (filters.dueFrom) query = query.gte('due_date', filters.dueFrom);
  if (filters.dueTo) query = query.lte('due_date', filters.dueTo);
  if (filters.bookingId) query = query.eq('booking_id', filters.bookingId);

  if (filters.q) {
    const escaped = filters.q.replace(/[%,]/g, '');
    query = query.or(
      [
        `invoice_number.ilike.%${escaped}%`,
        `customer_name.ilike.%${escaped}%`,
        `customer_email.ilike.%${escaped}%`,
        `customer_phone.ilike.%${escaped}%`,
        `customer_postcode.ilike.%${escaped}%`,
        `booking_ref_snapshot.ilike.%${escaped}%`,
      ].join(','),
    );
  }

  switch (filters.sort) {
    case 'oldest':
      query = query.order('created_at', { ascending: true });
      break;
    case 'due_soonest':
      query = query.order('due_date', { ascending: true, nullsFirst: false });
      break;
    case 'highest_total':
      query = query.order('total', { ascending: false });
      break;
    case 'highest_outstanding':
      query = query.order('amount_due', { ascending: false });
      break;
    case 'newest':
    default:
      query = query.order('created_at', { ascending: false });
      break;
  }

  return query;
}

async function handleList(req, res, headers) {
  const params = new URL(req.url, 'https://x').searchParams;

  const page = parsePositiveInt(params.get('page'), 1);
  const pageSize = Math.min(parsePositiveInt(params.get('pageSize'), DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);

  const sort = params.get('sort') || 'newest';
  if (!INVOICE_SORT_VALUES.includes(sort)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: `sort must be one of: ${INVOICE_SORT_VALUES.join(', ')}` }));
  }

  const documentStatus = params.get('documentStatus') || null;
  if (documentStatus && !INVOICE_DOCUMENT_STATUS_VALUES.includes(documentStatus)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: `documentStatus must be one of: ${INVOICE_DOCUMENT_STATUS_VALUES.join(', ')}` }));
  }

  const paymentStatus = params.get('paymentStatus') || null;
  if (paymentStatus && !INVOICE_PAYMENT_STATUS_VALUES.includes(paymentStatus)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: `paymentStatus must be one of: ${INVOICE_PAYMENT_STATUS_VALUES.join(', ')}` }));
  }

  const bookingId = params.get('bookingId') || null;
  if (bookingId && !isValidUuid(bookingId)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'bookingId must be a valid UUID' }));
  }

  const rawQ = params.get('q');
  const q = rawQ ? sanitiseFreeTextFilter(rawQ) : null;
  if (rawQ && !q) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'q filter is invalid' }));
  }

  const delivery = params.get('delivery') === 'unsent' ? 'unsent' : null;
  // "Overdue" means due before today in UK time; the date itself is computed
  // here, never taken from the browser.
  const overdue = params.get('overdue') === '1'
    ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    : null;

  const dueFrom = params.get('dueFrom') || null;
  if (dueFrom && !isValidDateString(dueFrom)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'dueFrom must be YYYY-MM-DD' }));
  }
  const dueTo = params.get('dueTo') || null;
  if (dueTo && !isValidDateString(dueTo)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'dueTo must be YYYY-MM-DD' }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  try {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, error, count } = await buildQuery(supabase, {
      documentStatus, paymentStatus, bookingId, q, dueFrom, dueTo, sort, delivery, overdue,
    }).range(from, to);

    if (error) {
      console.error('[admin/api] invoices list query failed:', error.code, error.message);
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Failed to load invoices' }));
    }

    const totalCount = count ?? 0;
    const results = (data || []).map(toInvoiceCard);

    res.writeHead(200, headers);
    res.end(JSON.stringify({
      results, page, pageSize, totalCount, hasMore: from + results.length < totalCount,
    }));
  } catch (err) {
    console.error('[admin/api] invoices list unexpected error:', err?.message);
    res.writeHead(500, headers);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}

async function handleCreate(req, res, headers, auth) {
  let body;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (err) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: err.message || 'Invalid request body' }));
  }

  if (body.bookingId && !isValidUuid(body.bookingId)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'bookingId must be a valid UUID' }));
  }

  const supabase = getServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: 'Server misconfiguration' }));
  }

  try {
    const result = await createDraftInvoice(supabase, body, auth.admin.id);
    if (!result.ok) {
      res.writeHead(result.status || 400, headers);
      return res.end(JSON.stringify({ error: result.error }));
    }

    const { data: created, error: fetchErr } = await supabase
      .from('invoices')
      .select('*')
      .eq('id', result.invoiceId)
      .single();
    if (fetchErr) {
      res.writeHead(500, headers);
      return res.end(JSON.stringify({ error: 'Invoice created but failed to load it back' }));
    }

    res.writeHead(201, headers);
    res.end(JSON.stringify(toInvoiceDetail(created)));
  } catch (err) {
    console.error('[admin/api] invoice create unexpected error:', err?.message);
    res.writeHead(500, headers);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}

// GET /api/invoices — filtered, sorted, paginated invoice list.
// POST /api/invoices — create a draft invoice (manual, or booking-based
// when bookingId is supplied — the booking itself is never modified).
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  const headers = { ...corsHeaders(origin), 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    return res.end();
  }

  // The scheduler's own entry point. It carries a worker secret instead of an
  // admin login, so it is handled before the admin check and nowhere else.
  const routeParams = new URL(req.url, 'https://x').searchParams;
  // Separate action so a missing or malformed test target never selects the batch worker.
  if (routeParams.getAll('action').length > 1) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: 'Ambiguous action' }));
  }
  if (routeParams.get('action') === 'process-scheduled-owner-test') return handleProcessScheduled(req, res, headers, true);
  if (routeParams.get('action') === 'process-scheduled') return handleProcessScheduled(req, res, headers);

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }

  if (req.method === 'GET' && routeParams.get('view') === 'emailQueue') return handleOpenEmailQueue(res, headers);
  if (req.method === 'GET') return handleList(req, res, headers);
  return handleCreate(req, res, headers, auth);
}

// POST /api/invoices?action=process-scheduled — sends invoice emails whose
// time has come. Called by the database scheduler every few minutes. It can
// send customer email, so it must never be used as a diagnostic.
async function handleProcessScheduled(req, res, headers, ownerTest = false) {
  const send = (status, body) => { res.writeHead(status, headers); return res.end(JSON.stringify(body)); };
  if (req.method !== 'POST' || !isInvoiceEmailWorker(req)) return send(401, { error: 'Unauthorised' });
  const isolation = previewIsolation();
  if (!isolation.ok || (ownerTest && isolation.preview)) return send(403, { error: 'Not available on this deployment' });
  if (!invoiceEmailQueueEnabled()) return send(200, { status: 'disabled' });
  let body;
  try { body = await readJsonBody(req, 1024); } catch { return send(400, { error: 'Invalid worker request' }); }
  if (!ownerTest && (!body || Array.isArray(body) || typeof body !== 'object' || Object.keys(body).length)) {
    return send(400, { error: 'Batch worker requires an empty object' });
  }
  const supabase = getServiceClient();
  if (!supabase) return send(500, { error: 'Server misconfiguration' });
  try {
    if (ownerTest) {
      const result = await processOwnerInvoiceTest(supabase, body);
      return send(result.ok ? 200 : result.status, result);
    }
    const result = await processDueInvoiceEmails(supabase);
    return result.ok ? send(200, { status: 'ok', ...result }) : send(503, { error: 'Queue unavailable' });
  } catch (err) {
    console.error('[admin/api] scheduled invoice email run failed:', err?.name || 'error');
    return send(503, { error: 'Queue unavailable' });
  }
}

// GET /api/invoices?view=emailQueue — every invoice email still waiting for
// its time or for the owner's decision.
async function handleOpenEmailQueue(res, headers) {
  const send = (status, body) => { res.writeHead(status, headers); return res.end(JSON.stringify(body)); };
  if (!invoiceEmailQueueEnabled()) return send(200, { enabled: false, emails: [] });
  const supabase = getServiceClient();
  if (!supabase) return send(500, { error: 'Server misconfiguration' });
  const listed = await listOpenInvoiceEmails(supabase);
  return listed.ok ? send(200, { enabled: true, emails: listed.emails }) : send(listed.status, { error: listed.error });
}
