import { createSign } from "node:crypto";
import { calendarAction, calendarEvent } from "./bookingCalendar.js";
import { isHostedPreview } from "./previewIsolation.js";

export { calendarEvent };

const money = (p) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(p / 100);
export function ownerBookingTitle(payload) {
  if (payload.kind === "confirmation") return payload.journey.paid_pence > 0
    ? "DEPOSIT PAID — BOOKING CONFIRMED" : "BOOKING CONFIRMED";
  return ({ revised_confirmation: "BOOKING TIME UPDATED", receipt: "BOOKING PAYMENT RECEIVED",
    reschedule_received: "RESCHEDULE REQUEST — ACTION NEEDED", cancellation_requested: "CANCELLATION REQUEST — ACTION NEEDED",
    cancelled: "BOOKING CANCELLED", payment_review: "PAYMENT RECEIVED — REVIEW NEEDED" })[payload.kind] || "BOOKING UPDATE";
}
export function ownerBookingText(payload) {
  const j = payload.journey, s = j.snapshot || j.draft;
  return [ownerBookingTitle(payload), `Reference: ${payload.reference}`, `Customer: ${payload.name}`,
    `Service: ${s.service}`, `Appointment: ${s.date} · ${s.time} (London time)`,
    `Address: ${s.address}, ${s.postcode}`, `Agreed total: ${money(s.totalPence)}`,
    `Paid: ${money(j.paid_pence)}`, `Remaining: ${money(Math.max(0, s.totalPence - j.paid_pence + j.refunded_pence))}`,
    payload.payment?.method ? `Payment method: ${payload.payment.method.replaceAll("_", " ")}` : "",
    j.customer_request ? `Customer request: ${j.customer_request.kind} ${j.customer_request.date || ""} ${j.customer_request.time || ""}\n${j.customer_request.reason || ""}` : "",
    `CRM: https://admin.vveclean.co.uk/bookings/${j.booking_id}`].filter(Boolean).join("\n");
}
export async function sendBookingTelegram(payload, { test = false } = {}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = test ? process.env.BOOKING_JOURNEY_TEST_TELEGRAM_CHAT_ID : process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) throw new Error(test ? "Test Telegram destination is not configured." : "Booking Telegram notifications are not configured.");
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: `${test ? "[TEST] " : ""}${ownerBookingText(payload)}`.slice(0, 4000), link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(12000),
    });
  } catch { throw new Error("Telegram could not be reached. Check delivery before retrying."); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) throw new Error(`Telegram delivery failed (${response.status}).`);
}

// Only a dedicated secondary calendar is eligible. Test mode never falls
// back to a live ID. Check the cutover before selecting or claiming work.
export function calendarSettings({ test = false } = {}) {
  if (process.env.BOOKING_CALENDAR_ENABLED !== "true") return { status: "disabled" };
  const from = (process.env.BOOKING_CALENDAR_SYNC_FROM || "").replace(/(T\d\d:\d\d:\d\d)Z$/, "$1.000Z");
  const live = process.env.BOOKING_CALENDAR_ID?.trim().toLowerCase();
  const preview = process.env.BOOKING_CALENDAR_TEST_ID?.trim().toLowerCase();
  const calendar = test || isHostedPreview() || process.env.BOOKING_JOURNEY_MODE !== "live" ? preview : live;
  if (!Number.isFinite(Date.parse(from)) || new Date(from).toISOString() !== from
    || !/^[a-z0-9_-]+@group\.calendar\.google\.com$/.test(calendar)
    || live === preview || !process.env.BOOKING_CALENDAR_SERVICE_ACCOUNT_EMAIL?.trim()
    || !process.env.BOOKING_CALENDAR_PRIVATE_KEY?.trim()) return { status: "needs_review" };
  return { status: "ready", calendar, from };
}

async function googleRequest(url, options) {
  try {
    return await fetch(url, { ...options, redirect: "error" });
  } catch {
    // Request errors can include credentials, provider responses and URLs.
    throw new Error("Calendar connection interrupted. Retry will check the existing event first.");
  }
}

async function calendarToken(signal) {
  const email = process.env.BOOKING_CALENDAR_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.BOOKING_CALENDAR_PRIVATE_KEY?.replaceAll("\\n", "\n");
  if (!email || !key) throw new Error("Google Calendar service connection is not configured.");
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iss: email, scope: "https://www.googleapis.com/auth/calendar.events", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  let signature;
  try { signature = createSign("RSA-SHA256").update(unsigned).sign(key, "base64url"); }
  catch { throw new Error("Google Calendar signing key is invalid."); }
  const response = await googleRequest("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }), signal });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token) throw new Error("Google Calendar authentication failed.");
  return data.access_token;
}
export async function syncBookingCalendar(booking, journey, { test = false, createdAt } = {}) {
  const settings = calendarSettings({ test });
  if (settings.status !== "ready" || !(Date.parse(createdAt) >= Date.parse(settings.from))) return "deferred";
  const event = calendarEvent(booking, journey);
  if (!event) return "skip";
  const signal = AbortSignal.timeout(8000);
  const token = await calendarToken(signal);
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(settings.calendar)}/events`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const resource = `${base}/${event.id}`;
  const fields = "id,status,etag,extendedProperties(private),attendeesOmitted,attendees(id)";
  const existing = await googleRequest(`${resource}?fields=${fields}&maxAttendees=1`, { headers, signal });
  if (![200, 404, 410].includes(existing.status)) throw new Error(`Calendar lookup failed (${existing.status}).`);
  const prior = existing.ok ? await existing.json().catch(() => null) : null;
  if (existing.ok && prior?.id !== event.id) throw new Error("Calendar event lookup could not be verified.");
  if (existing.status === 410 && event.status !== "cancelled") throw new Error("Check the removed calendar event before retrying.");
  const action = calendarAction(event, prior);
  if (action === "unchanged") return action;
  const response = await googleRequest(`${prior ? resource : base}?sendUpdates=none`, {
    method: action === "cancel" ? "DELETE" : prior ? "PUT" : "POST",
    headers: { ...headers, ...(prior ? { "If-Match": prior.etag } : {}) },
    ...(action === "cancel" ? {} : { body: JSON.stringify(event) }), signal,
  });
  // A lost response, insert conflict or version conflict goes back through
  // the outbox. A fresh GET precedes every retry, including manual retries.
  if (!response.ok) throw new Error(`Calendar update failed (${response.status}). Retry will check the latest booking.`);
  return action;
}
