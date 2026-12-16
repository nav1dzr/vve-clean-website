import { rejectUnsafePreview, isHostedPreview } from './_lib/previewIsolation.js';
import { deliverPaymentLinkAlert, paymentLinkAlertText, paymentLinkKeyboard } from './_lib/paymentLinkAlert.js';
import Stripe from 'stripe';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';
import https from 'node:https';
import { splitServiceDetail } from './_lib/formatBookingItems.js';
import { findOrCreateCustomerForPaidBooking } from './_lib/customerSync.js';
import { emailWordmarkHtml } from './_lib/emailBrand.js';
import { bookingBusinessText, bookingCustomerText } from './_lib/emailPlainText.js';
import { DEPOSIT_PENCE, recordJourneyPayment, recordJourneyRefund } from '../admin/api/_lib/bookingJourney.js';
import { isInvoiceOrPaymentLink } from '../admin/api/_lib/bookingDeposit.js';

// A Lambda crash leaves the event in 'processing'. After this window Stripe
// retries are allowed to re-claim it.
const STALE_PROCESSING_MS = 10 * 60 * 1000; // 10 minutes

function operationalErrorCode(error, fallback = 'operation_failed') {
  const candidate = error && typeof error === 'object'
    ? error.code ?? error.type ?? error.status ?? error.responseCode
    : null;
  const code = String(candidate ?? '')
    .replace(/[^A-Za-z0-9_.:-]/g, '')
    .slice(0, 40);
  return code || fallback;
}

// Historical website checkouts only. Completion can precede settlement.
// Check the signed session's payment fields before using the archived form's
// metadata to distinguish it from unrelated payments on the same account.
export function isWebsiteDepositCheckout(session) {
  if (!session || isInvoiceOrPaymentLink(session) ||
      typeof session.id !== 'string' || !session.id.startsWith('cs_') ||
      session.mode !== 'payment' || session.payment_status !== 'paid' ||
      session.currency !== 'gbp' || session.amount_total !== DEPOSIT_PENCE) return false;
  const meta = session.metadata && typeof session.metadata === 'object' ? session.metadata : {};
  const has = (key) => typeof meta[key] === 'string' && meta[key].trim() !== '';
  return !has('journey') && has('service')
    && (has('fullName') || has('email') || has('phone'))
    && (has('confirmation_token') || meta.deposit === String(DEPOSIT_PENCE / 100));
}

export function stripeEventOccurredAt(created) {
  if (!Number.isSafeInteger(created) || created < 0) return null;
  const date = new Date(created * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Atomically claim a Stripe event for processing.
// Returns { claimed: true } when we own the event and should proceed.
// Returns { claimed: false, duplicate: true } when another handler already
//   completed (or is actively handling) this event — caller returns 200.
// Returns { claimed: false, tableError: true } when the idempotency table is
//   unavailable — caller proceeds without the guard (logs warning).
async function claimStripeEvent(supabase, eventId, eventType) {
  const { error: insertErr } = await supabase
    .from('processed_stripe_events')
    .insert({
      event_id:   eventId,
      event_type: eventType,
      status:     'processing',
      claimed_at: new Date().toISOString(),
    });

  if (!insertErr) return { claimed: true };

  if (insertErr.code !== '23505') {
    // Table missing or other infrastructure error.
    return { claimed: false, tableError: true, error: insertErr };
  }

  // Unique violation — row already exists. Read current state.
  const { data: row, error: readErr } = await supabase
    .from('processed_stripe_events')
    .select('status, claimed_at')
    .eq('event_id', eventId)
    .maybeSingle();

  if (readErr || !row) return { claimed: false, tableError: true };

  if (row.status === 'completed') {
    return { claimed: false, duplicate: true };
  }

  if (row.status === 'failed') {
    // Previous attempt failed — re-claim atomically.
    const { data: reclaimed } = await supabase
      .from('processed_stripe_events')
      .update({ status: 'processing', claimed_at: new Date().toISOString() })
      .eq('event_id', eventId)
      .eq('status', 'failed')
      .select('event_id')
      .maybeSingle();
    return reclaimed ? { claimed: true } : { claimed: false, duplicate: true };
  }

  // status === 'processing'
  const age = Date.now() - new Date(row.claimed_at).getTime();
  if (age < STALE_PROCESSING_MS) {
    // Another Lambda is actively processing this event.
    // Return a distinct signal so the caller returns 503 (retryable), not 200.
    // If that Lambda crashes, Stripe will retry and eventually the stale path below
    // re-claims the event.
    return { claimed: false, activeProcessing: true };
  }

  // Stale processing — crashed Lambda. Re-claim atomically.
  // Include claimed_at in the WHERE clause so that two concurrent stale-recovery
  // attempts cannot both acquire the event: the first update changes claimed_at,
  // causing the second's WHERE to match no row.
  const { data: reclaimed } = await supabase
    .from('processed_stripe_events')
    .update({ status: 'processing', claimed_at: new Date().toISOString() })
    .eq('event_id', eventId)
    .eq('status', 'processing')
    .eq('claimed_at', row.claimed_at)
    .select('event_id')
    .maybeSingle();
  return reclaimed ? { claimed: true } : { claimed: false, duplicate: true };
}

// Upserts a booking row on conflict of stripe_session_id — safe even when
// the checkout-time insert (api/create-checkout-session.js) never ran or
// failed. That INSERT path (only taken when no row for this session
// exists yet) can still collide on the separate booking_ref unique
// constraint if buildBookingRef's non-atomic SELECT-then-insert raced with
// another request computing the same "next available" ref (see that
// file's buildBookingRef comment). A 23505 here can only be that
// constraint — a stripe_session_id conflict is exactly what onConflict
// already resolves as an UPDATE, never an error — so it's safe to retry
// with a tie-breaking suffix rather than the previous behaviour of
// failing this webhook delivery permanently (Stripe retries would hit the
// identical collision forever, per this project's audit finding D2 — the
// paid booking would never be persisted). Returns the ref that was
// actually persisted, which may differ from the one requested. Suffix
// style (`-1`, `-2`, ...) deliberately matches buildBookingRef's own
// pre-existing -N suffix convention (api/create-checkout-session.js and
// admin/api/_lib/customerLifecycle.js's buildManualBookingRef) rather than
// inventing a new one.
const MAX_REF_COLLISION_RETRIES = 5;

export async function upsertBookingWithRefRetry(supabase, bookingRow, maxRetries = MAX_REF_COLLISION_RETRIES) {
  let dbErr = null;
  let bookingRef = bookingRow.booking_ref;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const candidateRef = attempt === 0 ? bookingRef : `${bookingRef}-${attempt}`;
    const { error } = await supabase.from('bookings').upsert(
      { ...bookingRow, booking_ref: candidateRef },
      { onConflict: 'stripe_session_id' },
    );
    dbErr = error;
    if (!error) {
      bookingRef = candidateRef;
      break;
    }
    if (error.code !== '23505') break;
    console.warn('[webhook] booking_ref collision — retrying with a new suffix (attempt', attempt + 1, ')');
  }
  return { error: dbErr, bookingRef };
}

async function markEventCompleted(supabase, eventId) {
  try {
    await supabase
      .from('processed_stripe_events')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('event_id', eventId);
  } catch (e) {
    console.warn('[webhook] markEventCompleted failed (non-fatal) — code:', operationalErrorCode(e));
  }
}

async function markEventFailed(supabase, eventId, detail) {
  try {
    await supabase
      .from('processed_stripe_events')
      .update({ status: 'failed', error_detail: operationalErrorCode(detail) })
      .eq('event_id', eventId);
  } catch (e) {
    console.warn('[webhook] markEventFailed failed (non-fatal) — code:', operationalErrorCode(e));
  }
}

export const config = { api: { bodyParser: false } };

// Decode the `role` claim from a Supabase JWT without logging the key itself.
// Supabase JWTs are standard HS256 tokens — the payload is plain base64url JSON.
// Returns 'service_role', 'anon', or 'unknown'/'unparseable'.
function supabaseKeyRole(key) {
  try {
    const b64 = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(b64, 'base64').toString('utf8');
    const payload = JSON.parse(json);
    return typeof payload.role === 'string' ? payload.role : 'unknown';
  } catch {
    return 'unparseable';
  }
}

function getSupabase() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('[supabase] missing env var —',
      !url ? 'VITE_SUPABASE_URL' : '', !key ? 'SUPABASE_SERVICE_ROLE_KEY' : '');
    return null;
  }
  const role = supabaseKeyRole(key);
  console.log('[supabase] service-role configuration checked:', role === 'service_role' ? 'ok' : 'invalid_role');
  if (role !== 'service_role') {
    console.error(
      '[supabase] ⚠ SUPABASE_SERVICE_ROLE_KEY has an invalid role — expected "service_role".',
      'This will cause 42501 (permission denied) on every Supabase write.',
      'Go to Vercel → Settings → Environment Variables and replace the value with',
      'the service_role key from Supabase → Project Settings → API → service_role (secret).',
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

async function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function makeTransport() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_SENDER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

function escHtml(v) {
  return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Itemised where quoteConfig produced item-level detail at checkout time;
// falls back to the broad service category otherwise. Shared by both
// customer and business emails so the two never drift out of sync.
function serviceDetailHtml(meta) {
  const itemLines = splitServiceDetail(meta.service_detail || meta.service);
  if (itemLines.length === 0) return '—';
  if (itemLines.length === 1) return escHtml(itemLines[0]);
  return itemLines.map((l) => escHtml(l)).join('<br>');
}

function telegramText(meta, bookingRef) {
  const isLeaflet = meta.last_source === 'leaflet' || meta.offer_code === 'LEAFLET20';
  const location  = [meta.address, meta.postcode].filter(Boolean).join(', ') || '—';
  const datetime  = meta.date
    ? `${meta.date}${meta.time ? ' · ' + meta.time : ''}`
    : 'TBC';

  const priceNum    = Number(meta.price)           || 0;
  const stdTotal    = Number(meta.standard_total)  || 0;
  const discountAmt = Number(meta.discount_amount) || 0;
  const balance     = Math.max(0, priceNum - 30);

  const priceLines = isLeaflet && stdTotal > 0
    ? [
        `💷 <b>Standard price:</b> £${stdTotal}`,
        `🏷️ <b>Leaflet discount 20%:</b> −£${discountAmt}`,
        `✅ <b>Final total:</b> £${priceNum}`,
        `💳 <b>Deposit paid:</b> £30`,
        `🕐 <b>Balance after clean:</b> £${balance}`,
      ]
    : [
        `💷 <b>Price:</b> £${priceNum || '—'}`,
        `💳 <b>Deposit paid:</b> £30`,
      ];

  const sourceLines = isLeaflet
    ? [
        '',
        `📍 <b>Source:</b> Leaflet`,
        `🎟️ <b>Offer:</b> LEAFLET20`,
        `🔗 <b>Landing page:</b> /leaflet`,
      ]
    : meta.last_source
      ? [`📍 <b>Source:</b> ${escHtml(meta.last_source)}`]
      : [];

  // Itemised where available (built server-side from quoteConfig at checkout
  // time); falls back to the broad category (e.g. "Carpet & upholstery ·
  // 2 items") when no item-level detail was stored.
  const itemLines = splitServiceDetail(meta.service_detail || meta.service);
  const serviceLines = [`🧹 <b>Service:</b>`, ...itemLines.map((l) => `• ${escHtml(l)}`)];

  return [
    isLeaflet ? '🚨 <b>NEW LEAFLET BOOKING</b>' : '🔔 <b>New Booking — VVE Clean</b>',
    '',
    `📋 <b>Ref:</b> <code>${escHtml(bookingRef)}</code>`,
    `👤 <b>Name:</b> ${escHtml(meta.fullName)}`,
    `📱 <b>Phone:</b> ${escHtml(meta.phone) || '—'}`,
    `📧 <b>Email:</b> ${escHtml(meta.email) || '—'}`,
    `🏠 <b>Address:</b> ${escHtml(location)}`,
    ...serviceLines,
    `📅 <b>Requested date/time:</b> ${escHtml(datetime)}`,
    ...priceLines,
    ...sourceLines,
  ].join('\n');
}

// Google Apps Script POST flow:
//   1. POST /exec  → script runs → 302 to /echo?...
//   2. GET  /echo  → returns the ContentService JSON output
function httpsGet(urlStr, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 5) return reject(Object.assign(new Error('Sheets request failed'), { code: 'redirect_limit' }));
    const u   = new URL(urlStr);
    const req = https.request(
      { hostname: u.hostname, path: u.pathname + u.search, method: 'GET' },
      (res) => {
        console.log(`[sheets] GET hop ${hops} status:`, res.statusCode);
        if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          return httpsGet(res.headers.location, hops + 1).then(resolve).catch(reject);
        }
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: data });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

function postToAppsScript(urlStr, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const u    = new URL(urlStr);
    const req  = https.request(
      {
        hostname: u.hostname,
        path:     u.pathname + u.search,
        method:   'POST',
        headers:  { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      },
      (res) => {
        console.log('[sheets] POST /exec status:', res.statusCode);
        if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          return httpsGet(res.headers.location).then(resolve).catch(reject);
        }
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: data });
        });
      },
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function sendToGoogleSheets(meta, bookingRef, session) {
  console.log('[sheets] Google Sheets save started');
  console.log('[sheets] GOOGLE_SHEETS_URL exists:', !!process.env.GOOGLE_SHEETS_URL);
  console.log('[sheets] GOOGLE_SHEETS_SECRET exists:', !!process.env.GOOGLE_SHEETS_SECRET);

  const endpoint = process.env.GOOGLE_SHEETS_URL;
  const secret   = process.env.GOOGLE_SHEETS_SECRET;
  if (!endpoint || !secret) {
    console.log('[sheets] Google Sheets save skipped — env vars missing');
    return;
  }

  const price = Number(meta.price) || 0;
  const { status, body } = await postToAppsScript(endpoint, {
    secret,
    booking_ref:               bookingRef,
    payment_status:            'paid',
    full_name:                 meta.fullName || '',
    email:                     meta.email    || '',
    phone:                     meta.phone    || '',
    service:                   meta.service_detail || meta.service || '',
    address:                   meta.address  || '',
    postcode:                  meta.postcode || '',
    preferred_date:            meta.date     || '',
    preferred_time:            meta.time     || '',
    price:                     price,
    stripe_session_id:         session.id,
    stripe_payment_intent_id:  session.payment_intent || '',
    notes:                     meta.message  || '',
  });

  if (status < 200 || status >= 300) {
    throw Object.assign(new Error('Sheets request failed'), { code: `http_${status}` });
  }

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch (_) {
    throw Object.assign(new Error('Sheets response invalid'), { code: 'invalid_json' });
  }

  if (!parsed.success) {
    throw Object.assign(new Error('Sheets request rejected'), { code: 'provider_rejected' });
  }

  console.log('[sheets] Google Sheets save success');
}

async function sendTelegram(text, keyboard) {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log('[webhook] Telegram env vars not set — skipping notification');
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId, text, parse_mode: 'HTML',
      reply_markup: keyboard,
    }),
  });
  if (!res.ok) {
    await res.text();
    throw Object.assign(new Error('Telegram request failed'), { code: `http_${res.status}` });
  }
  console.log('[webhook] Telegram notification sent');
}

function customerEmailHtml(meta, bookingRef) {
  const dateRow = meta.date
    ? `<tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Requested date / time</td>` +
      `<td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">` +
      `${escHtml(meta.date)}${meta.time ? ' · ' + escHtml(meta.time) : ''}</td></tr>`
    : '';
  const addressRow = (meta.address || meta.postcode)
    ? `<tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Location</td>` +
      `<td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">` +
      `${escHtml([meta.address, meta.postcode].filter(Boolean).join(', '))}</td></tr>`
    : '';
  const isManualQuote    = meta.quote_mode === 'manual_quote';
  const remainingBalance = meta.price
    ? `£${Math.max(0, Number(meta.price) - 30).toLocaleString('en-GB')}`
    : 'to be confirmed';
  // Required wording — the appointment is a request until the business
  // confirms availability separately (never claimed here, since this email
  // is sent immediately on payment, before any manual confirmation).
  const requestFor = meta.date
    ? `your request for ${escHtml(meta.date)}${meta.time ? ' during ' + escHtml(meta.time) : ''}`
    : 'your booking request';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;padding:0;background:#f5f6f8;font-family:Arial,Helvetica,sans-serif;color:#1c1917}</style>
</head>
<body>
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
  <tr><td style="background:#020b24;padding:28px 32px;border-radius:12px 12px 0 0">
    ${emailWordmarkHtml({ inverse: true })}
  </td></tr>
  <tr><td style="background:#fff;padding:32px;border:1px solid #E3E7EE;border-top:none;border-radius:0 0 12px 12px">
    <h1 style="font-size:22px;color:#020b24;margin:0 0 8px;font-family:Georgia,serif">Payment received — booking request submitted</h1>
    <p style="color:#6B7280;margin:0 0 24px;font-size:15px">Hi ${escHtml(meta.fullName) || 'there'}, we have received your £30 deposit and ${requestFor}. We will confirm availability within one business hour.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E3E7EE;border-radius:8px;overflow:hidden;margin:0 0 24px">
      <tr style="background:#f7f8fa"><td colspan="2" style="padding:10px 16px;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#b8960c;font-weight:700">Your booking request</td></tr>
      <tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px;width:40%">Service</td>
          <td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">${serviceDetailHtml(meta)}</td></tr>
      <tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Total</td>
          <td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">${meta.price ? '£' + meta.price : (isManualQuote ? 'Quote to be confirmed' : '—')}</td></tr>
      ${dateRow}
      ${addressRow}
      <tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Deposit paid</td>
          <td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">£30 ✓</td></tr>
      <tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Remaining balance</td>
          <td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px">${remainingBalance} (due on the day)</td></tr>
      <tr><td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px">Reference</td>
          <td style="padding:10px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px;word-break:break-all">${escHtml(bookingRef)}</td></tr>
    </table>
    <p style="color:#1e3a5f;font-size:14px;margin:0 0 8px">The £30 deposit comes off your final bill. If you need to change anything, contact us with your reference number above.</p>
    <p style="color:#6B7280;font-size:13px;margin:0 0 24px">Phone: <strong>020 8050 2233</strong> · Email: <strong>contact@vveclean.co.uk</strong></p>
    <a href="https://wa.me/447845451111" style="display:inline-block;background:#25D366;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px">Message us on WhatsApp</a>
  </td></tr>
</table>
<p style="color:#9ca3af;font-size:11px;margin:16px 0 0;text-align:center">VVE Clean Ltd · vveclean.co.uk · 020 8050 2233</p>
</td></tr></table>
</body></html>`;
}

function businessEmailHtml(meta, bookingRef) {
  const rows = [
    ['Full name',      escHtml(meta.fullName) || '—'],
    ['Email',          escHtml(meta.email)    || '—'],
    ['Phone',          escHtml(meta.phone)    || '—'],
    ['Address',        escHtml([meta.address, meta.postcode].filter(Boolean).join(', ')) || '—'],
    ['Service',        serviceDetailHtml(meta)],
    ['Total',          meta.price    ? `£${meta.price}` : (meta.quote_mode === 'manual_quote' ? 'Quote to be confirmed' : '—')],
    ['Requested date / time', meta.date ? `${escHtml(meta.date)}${meta.time ? ' · ' + escHtml(meta.time) : ''}` : '—'],
    ['Deposit paid',   '£30'],
    ['Remaining',      meta.price    ? `£${Math.max(0, Number(meta.price) - 30)}` : '—'],
    ['Notes',          escHtml(meta.message)  || '—'],
    ['Booking ref',    escHtml(bookingRef)],
  ]
    .map(([k, v]) =>
      `<tr>` +
      `<td style="padding:9px 16px;border-top:1px solid #E3E7EE;color:#6B7280;font-size:14px;white-space:nowrap;width:35%">${k}</td>` +
      `<td style="padding:9px 16px;border-top:1px solid #E3E7EE;color:#020b24;font-weight:600;font-size:14px;word-break:break-all">${v}</td>` +
      `</tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:32px 16px;background:#f5f6f8;font-family:Arial,sans-serif;color:#1c1917">
  <h2 style="color:#020b24;margin:0 0 4px;font-family:Georgia,serif">New booking — ${escHtml(meta.fullName) || '—'}</h2>
  <p style="color:#6B7280;font-size:14px;margin:0 0 20px">${escHtml(meta.service) || '—'} · ref: ${escHtml(bookingRef)}</p>
  <table cellpadding="0" cellspacing="0" style="border:1px solid #E3E7EE;border-radius:8px;overflow:hidden;background:#fff;width:100%;max-width:560px">
    <tr style="background:#f7f8fa">
      <td colspan="2" style="padding:10px 16px;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#b8960c;font-weight:700">Booking details</td>
    </tr>
    ${rows}
  </table>
</body></html>`;
}

export default async function handler(req, res) {
  if (rejectUnsafePreview(res)) return;
  console.log('[webhook] received method:', req.method);

  if (req.method !== 'POST') {
    res.writeHead(405);
    return res.end('Method not allowed');
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    console.error('[webhook] STRIPE_SECRET_KEY is not set');
    res.writeHead(500);
    return res.end('Server misconfiguration: missing Stripe key');
  }
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    console.error('[webhook] STRIPE_WEBHOOK_SECRET is not set');
    res.writeHead(500);
    return res.end('Server misconfiguration: missing webhook secret');
  }

  let stripe;
  try {
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  } catch (err) {
    console.error('[webhook] Stripe init failed — code:', operationalErrorCode(err));
    res.writeHead(500);
    return res.end('Stripe init failed');
  }

  // ── Read + verify signature ──────────────────────────────────────────────────
  const sig = req.headers['stripe-signature'];
  if (!sig) {
    console.error('[webhook] No stripe-signature header');
    res.writeHead(400);
    return res.end('Missing Stripe signature');
  }

  const rawBody = await readRawBody(req);
  console.log('[webhook] raw body bytes:', rawBody.length);

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
    console.log('[webhook] signature verified — event type:', event.type);
  } catch (err) {
    console.error('[webhook] Signature verification FAILED — code:', operationalErrorCode(err, 'invalid_signature'));
    res.writeHead(400);
    return res.end('Webhook signature verification failed');
  }

  // ── Ignore non-payment events ───────────────────────────────────────────────
  // The agreed-booking flow has its own atomic payment ledger and outbox.
  // A live checkout can only confirm an existing CRM agreement.
  const journeyObject = event.data.object;
  if (isHostedPreview() && (event.livemode !== false || journeyObject.metadata?.journey !== 'v1')) {
    res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ error: 'Only test-mode events for the isolated booking journey are accepted in previews.' }));
  }
  // Test destinations can point at the public website. Do not let an authentic
  // sandbox event affect production bookings, payments or notifications.
  if (process.env.VERCEL_ENV === 'production' && event.livemode !== true) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true }));
  }
  // Dashboard and invoice Payment Links share this endpoint with booking deposits.
  // A link can even carry booking-like metadata. Keep it out of both booking paths.
  const successEvent = event.type === 'checkout.session.completed'
    || event.type === 'checkout.session.async_payment_succeeded';
  if (journeyObject.payment_link) {
    const alert = successEvent && paymentLinkAlertText(journeyObject, event.livemode === false);
    if (alert) {
      try {
        if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) throw new Error('Missing Telegram configuration');
        const keyboard = paymentLinkKeyboard(journeyObject, event.livemode === false);
        await deliverPaymentLinkAlert(getSupabase(), journeyObject, alert, text => sendTelegram(escHtml(text), keyboard));
      } catch (error) {
        console.error('[webhook] Payment Link Telegram alert requires attention:', operationalErrorCode(error));
        res.writeHead(503);
        return res.end('Payment notification pending');
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true }));
  }
  // A standalone invoice can carry copied booking metadata. Keep it out of
  // both deposit paths, while preserving the Payment Link alert above.
  if (successEvent && isInvoiceOrPaymentLink(journeyObject)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true, ignored: 'invoice_checkout' }));
  }
  if (journeyObject.metadata?.journey === 'v1') {
    const journeyDb = getSupabase();
    if (!journeyDb) { res.writeHead(503); return res.end('Booking database unavailable'); }
    try {
      if (successEvent) {
        const occurredAt = stripeEventOccurredAt(event.created);
        await recordJourneyPayment(journeyDb, journeyObject, occurredAt ? { occurredAt } : undefined);
        if (journeyObject.payment_status === 'paid') {
          // Reuse the established customer-directory sync after the new ledger
          // has durably recorded payment. A directory outage must not lose it.
          try {
            const { data: paidBooking } = await journeyDb.from('bookings')
              .select('full_name,email,phone,address,postcode,booking_ref,payment_status')
              .eq('id', journeyObject.metadata.booking_id).maybeSingle();
            if (paidBooking?.payment_status === 'paid') await findOrCreateCustomerForPaidBooking(journeyDb, paidBooking);
          } catch { console.warn('[webhook] booking customer directory sync requires retry'); }
        }
      } else if (event.type === 'charge.refunded') {
        await recordJourneyRefund(journeyDb, journeyObject);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ received: true }));
    } catch (error) {
      console.error('[webhook] booking journey reconciliation failed — code:', operationalErrorCode(error, '503'));
      res.writeHead(503); return res.end('Booking reconciliation pending; retry required');
    }
  }
  // The public deposit form is retired. A paid session without a CRM
  // agreement needs reconciliation instead of a new booking from metadata.
  if (event.livemode === true || process.env.VERCEL_ENV === 'production') {
    if (successEvent && journeyObject.payment_status === 'paid') {
      console.warn('[webhook] Unmatched paid checkout requires manual review in Stripe');
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true, ignored: 'no_active_booking_journey' }));
  }
  if (event.type !== 'checkout.session.completed') {
    console.log('[webhook] ignoring event:', event.type);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true }));
  }

  const session = event.data.object;
  const meta    = session.metadata || {};

  // Other checkouts without website booking details have no booking effects.
  if (!isWebsiteDepositCheckout(session)) {
    console.log('[webhook] ignoring checkout that is not a website booking deposit');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true, ignored: 'not_a_website_booking' }));
  }

  let bookingRef = meta.booking_ref || session.id;

  console.log('[webhook] payment completed — payment_status:', session.payment_status);

  // ── Idempotency — claim event before any side effects ───────────────────────
  // State machine: processing → completed (success) or failed (DB error).
  // A duplicate delivery is safe to return 200 immediately ONLY when the stored
  // status is 'completed'. A 'failed' status means the previous attempt's DB
  // write failed — Stripe retry must be allowed to re-process it.
  const supabase = getSupabase();
  let eventClaimed = false;

  if (supabase) {
    try {
      const claim = await claimStripeEvent(supabase, event.id, event.type);

      if (claim.duplicate) {
        // status was 'completed' — safe to deduplicate.
        console.log('[webhook] duplicate event already completed; returning 200');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ received: true }));
      }

      if (claim.activeProcessing) {
        // Another Lambda is actively handling this event (recent 'processing' status).
        // Returning 503 tells Stripe to retry. If that Lambda succeeds it will mark
        // the event 'completed' and the next retry deduplicates cleanly.
        // If it crashes, the stale-recovery path re-claims after STALE_PROCESSING_MS.
        console.log('[webhook] event actively processing by another invocation; returning 503 for Stripe retry');
        res.writeHead(503, { 'Retry-After': '30' });
        return res.end('Event processing in progress — Stripe will retry');
      }

      if (claim.claimed) {
        eventClaimed = true;
        console.log('[webhook] event claimed — status: processing');
      } else {
        // tableError — idempotency table unavailable; proceed without guard.
        console.warn('[webhook] idempotency guard unavailable — code:',
          operationalErrorCode(claim.error), '— proceeding without guard');
      }
    } catch (claimEx) {
      console.warn('[webhook] claimStripeEvent threw — code:', operationalErrorCode(claimEx), '— proceeding');
    }
  }

  // ── Persist booking to Supabase (MUST succeed before notifications) ─────────
  // Upsert on stripe_session_id so this is safe even if the initial insert failed.
  let dbPersisted = false;

  if (!supabase) {
    console.warn('[webhook] Supabase not configured — booking will not be persisted to DB');
    // Allow notifications in no-DB (dev/fallback) mode — booking data comes from Stripe metadata.
    dbPersisted = true;
  } else {
    try {
      const bookingRow = {
        booking_ref:               bookingRef,
        stripe_session_id:         session.id,
        stripe_payment_intent_id:  session.payment_intent || null,
        payment_status:            'paid',
        deposit_amount:            session.amount_total / 100,
        full_name:                 meta.fullName || null,
        email:                     meta.email    || null,
        phone:                     meta.phone    || null,
        address:                   meta.address  || null,
        postcode:                  meta.postcode || null,
        service:                   meta.service  || null,
        preferred_date:            meta.date     || null,
        preferred_time:            meta.time     || null,
        notes:                     meta.message  || null,
        // These four were previously omitted from this fallback path even
        // though checkout-time metadata always carries them (see
        // api/create-checkout-session.js) — a gap found while re-tracing the
        // "checkout-time insert failed, webhook recovers the row" path
        // (this project's Task 3 audit finding). confirmation_token in
        // particular is the secure lookup key api/confirmation-details.js
        // requires — without it, a customer's confirmation link falls back
        // to the less direct Stripe-session-ID lookup path instead of
        // failing outright, but recovering it here removes that gap.
        confirmation_token:          meta.confirmation_token || null,
        terms_accepted:              meta.terms_accepted === 'true' ? true : null,
        terms_accepted_at:           meta.terms_accepted_at || null,
        terms_version:               meta.terms_version || null,
        cancellation_policy_version: meta.cancellation_policy_version || null,
        // Mirrors create-checkout-session.js's own total_price write (see
        // that file's comment, and this project's audit finding D1) —
        // meta.price is the server-validated price already sent to Stripe,
        // so this is safe to trust here too. quote_config has no durable
        // copy in Stripe metadata (never sent — see that file's own
        // comment), so it cannot be recovered on this fallback path; a
        // booking recovered here needs its invoice items entered manually.
        total_price:               meta.price ? Number(meta.price) : null,
        updated_at:                new Date().toISOString(),
      };

      // Pre-collision-retry value, exactly what Stripe's own session
      // metadata already shows — compared against the persisted ref below
      // to decide whether Stripe's metadata needs a best-effort correction.
      const originalBookingRef = bookingRef;
      const { error: dbErr, bookingRef: persistedRef } = await upsertBookingWithRefRetry(supabase, bookingRow);
      bookingRef = persistedRef;

      if (dbErr) {
        // Mark the event as failed so Stripe retry can re-claim and reprocess it.
        if (eventClaimed) await markEventFailed(supabase, event.id, dbErr);
        console.error('[webhook] Supabase upsert FAILED — code:', operationalErrorCode(dbErr),
          '| returning 500 for Stripe retry');
        res.writeHead(500);
        return res.end('DB persistence failed — Stripe will retry');
      }

      console.log('[webhook] Booking upserted to Supabase');
      dbPersisted = true;

      // Mark the event completed here — immediately after durable persistence.
      // This means a notification failure will NOT cause Stripe to retry the webhook
      // (which would risk double-sending confirmed channels). Failed notifications
      // are recoverable by querying bookings WHERE telegram_sent=false etc.
      if (eventClaimed) {
        await markEventCompleted(supabase, event.id);
        console.log('[webhook] event marked completed (booking durable)');
      }

      // Attribution — in its own try/catch so column absence never breaks the webhook.
      if (meta.last_source || meta.offer_code) {
        try {
          const { error: attrErr } = await supabase.from('bookings').update({
            offer_code:                 meta.offer_code                 || null,
            discount_percent:           meta.discount_percent           ? Number(meta.discount_percent)           : null,
            standard_total:             meta.standard_total             ? Number(meta.standard_total)             : null,
            discount_amount:            meta.discount_amount            ? Number(meta.discount_amount)            : null,
            final_total_after_discount: meta.final_total_after_discount ? Number(meta.final_total_after_discount) : null,
            first_source:               meta.first_source               || null,
            last_source:                meta.last_source                || null,
            landing_page:               meta.landing_page               || null,
            utm_source:                 meta.utm_source                 || null,
            utm_medium:                 meta.utm_medium                 || null,
            utm_campaign:               meta.utm_campaign               || null,
            utm_content:                meta.utm_content                || null,
            gclid:                      meta.gclid                      || null,
          }).eq('stripe_session_id', session.id);
          if (attrErr) {
            console.warn('[webhook] Attribution update skipped — code:', operationalErrorCode(attrErr));
          } else {
            console.log('[webhook] Attribution saved');
          }
        } catch (attrEx) {
          console.warn('[webhook] Attribution update error — code:', operationalErrorCode(attrEx));
        }
      }

      // ── Keep Stripe's own metadata in sync with the persisted reference ──
      // upsertBookingWithRefRetry may have persisted a DIFFERENT ref than the
      // one frozen in Stripe's session metadata at checkout time (see that
      // function's header — a 23505 tie-break). Every downstream consumer
      // below (emails, Telegram, Sheets, CRM search) already uses the
      // reassigned `bookingRef` (the persisted one) — only Stripe's own
      // stored view of this session is at risk of still showing the stale
      // value. Best-effort only: never retried, never blocks the webhook
      // response; logs retain only a safe operational error code.
      //
      // The PaymentIntent's own metadata is deliberately not touched —
      // api/create-checkout-session.js never sets `payment_intent_data.
      // metadata` at session-creation time, so Stripe never copies the
      // Checkout Session's metadata onto the PaymentIntent; there is no
      // booking_ref on the PaymentIntent to keep in sync.
      if (bookingRef !== originalBookingRef) {
        try {
          await stripe.checkout.sessions.update(session.id, {
            metadata: { ...meta, booking_ref: bookingRef },
          });
          console.log('[webhook] Stripe session metadata booking_ref synced to persisted value');
        } catch (metaSyncErr) {
          console.warn('[webhook] Stripe session metadata sync failed (non-fatal) — code:',
            operationalErrorCode(metaSyncErr));
        }
      }

      // ── Customer sync — find or create a customer record for this
      // genuinely paid booking, so it is not left invisible on the
      // Customers page until a staff member manually clicks "Create
      // customer". Runs only here, after durable persistence of a PAID
      // booking — never for pending_payment (that insert happens in
      // api/create-checkout-session.js, which never touches `customers`)
      // and never for a superseded booking (superseded is a derived,
      // read-time-only label computed over pending rows by
      // admin/api/bookings/index.js — it is not a stored property and never
      // applies to a paid booking). Own try/catch: a failure here must never
      // roll back the booking, fail the webhook response, or block/duplicate
      // notifications.
      try {
        const syncResult = await findOrCreateCustomerForPaidBooking(supabase, {
          full_name:   meta.fullName || null,
          email:       meta.email    || null,
          phone:       meta.phone    || null,
          address:     meta.address  || null,
          postcode:    meta.postcode || null,
          booking_ref: bookingRef,
        });
        if (syncResult.ok) {
          console.log('[webhook] customer sync —', syncResult.created ? 'created' : 'linked existing');
        } else if (syncResult.skipped) {
          console.log('[webhook] customer sync skipped');
        } else {
          console.warn('[webhook] customer sync failed (non-fatal) — code:', operationalErrorCode(syncResult.error));
        }
      } catch (custSyncEx) {
        console.warn('[webhook] customer sync threw (non-fatal) — code:', operationalErrorCode(custSyncEx));
      }
    } catch (dbEx) {
      if (eventClaimed) await markEventFailed(supabase, event.id, dbEx);
      console.error('[webhook] Supabase unexpected error — code:', operationalErrorCode(dbEx),
        '| returning 500 for Stripe retry');
      res.writeHead(500);
      return res.end('DB unexpected error — Stripe will retry');
    }
  }

  // ── Notifications — only after booking is durably stored ────────────────────
  // Each notification is independent. One failure does not prevent others.
  // We track notification status back to Supabase where columns are available.

  const notifStatus = {
    email_customer_sent: false,
    email_business_sent: false,
    telegram_sent:       false,
    sheets_sent:         false,
  };

  // ── Email ──────────────────────────────────────────────────────────────────
  const emailEnvOk =
    !!process.env.GMAIL_SENDER &&
    !!process.env.GMAIL_APP_PASSWORD &&
    !!process.env.BUSINESS_EMAIL;

  if (!emailEnvOk) {
    console.error('[webhook] Email env vars missing:',
      !process.env.GMAIL_SENDER       ? 'GMAIL_SENDER '       : '',
      !process.env.GMAIL_APP_PASSWORD ? 'GMAIL_APP_PASSWORD '  : '',
      !process.env.BUSINESS_EMAIL     ? 'BUSINESS_EMAIL'       : '',
    );
  } else {
    const transport = makeTransport();
    try {
      await transport.verify();
      console.log('[webhook] SMTP connection verified OK');
    } catch (verifyErr) {
      console.error('[webhook] SMTP verify FAILED — code:', operationalErrorCode(verifyErr));
    }

    // Business alert
    try {
      await transport.sendMail({
        from:    `"VVE Clean Bookings" <${process.env.GMAIL_SENDER}>`,
        to:      process.env.BUSINESS_EMAIL,
        // Replying to the internal alert reaches the customer directly.
        ...(meta.email ? { replyTo: `"${meta.fullName || 'Customer'}" <${meta.email}>` } : {}),
        subject: `New booking — ref: ${bookingRef} — ${meta.service || 'Cleaning'}`,
        text:    bookingBusinessText(meta, bookingRef),
        html:    businessEmailHtml(meta, bookingRef),
      });
      console.log('[webhook] Business alert sent');
      notifStatus.email_business_sent = true;
    } catch (err) {
      console.error('[webhook] Business alert FAILED — code:', operationalErrorCode(err));
    }

    // Customer confirmation
    if (meta.email) {
      try {
        await transport.sendMail({
          from:    `"VVE Clean" <${process.env.GMAIL_SENDER}>`,
          to:      meta.email,
          replyTo: "contact@vveclean.co.uk",
          subject: `We've received your booking request — ${meta.service || 'VVE Clean'}`,
          text:    bookingCustomerText(meta, bookingRef),
          html:    customerEmailHtml(meta, bookingRef),
        });
        console.log('[webhook] Customer confirmation sent');
        notifStatus.email_customer_sent = true;
      } catch (err) {
        console.error('[webhook] Customer confirmation FAILED — code:', operationalErrorCode(err));
      }
    } else {
      console.log('[webhook] No customer email on file — skipping customer confirmation');
    }
  }

  // ── Telegram ───────────────────────────────────────────────────────────────
  try {
    await sendTelegram(telegramText(meta, bookingRef));
    notifStatus.telegram_sent = true;
  } catch (err) {
    console.error('[webhook] Telegram FAILED — code:', operationalErrorCode(err));
  }

  // ── Google Sheets ──────────────────────────────────────────────────────────
  try {
    await sendToGoogleSheets(meta, bookingRef, session);
    notifStatus.sheets_sent = true;
  } catch (err) {
    console.error('[webhook] Google Sheets FAILED — code:', operationalErrorCode(err));
  }

  // ── Update notification status in Supabase ─────────────────────────────────
  // Only write fields that succeeded this invocation. Never write false over an
  // existing true — if a prior invocation sent telegram and this one skipped it,
  // the prior true must be preserved.
  if (supabase && dbPersisted) {
    const successFields = Object.fromEntries(
      Object.entries(notifStatus).filter(([, v]) => v),
    );
    if (Object.keys(successFields).length > 0) {
      try {
        await supabase.from('bookings')
          .update(successFields)
          .eq('stripe_session_id', session.id);
      } catch (nsErr) {
        console.warn('[webhook] Notification status update failed (non-critical) — code:', operationalErrorCode(nsErr));
      }
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ received: true }));
}
