import {
  performAdminAction,
  deliverJourneyMessages,
  JourneyError,
  londonToday,
} from "../../admin/api/_lib/bookingJourney.js";
import { calendarSettings } from "../../admin/api/_lib/bookingIntegrations.js";
import { deliverBookingMeasurements } from "./depositMeasurement.js";
import { deliverGa4Measurements, purgeExpiredGa4Measurements } from './ga4Measurement.js';
import {
  deliverBookingRequestNotifications,
  safeOperationalCode,
} from "./bookingRequestNotifications.js";

export async function purgeExpiredBookingMeasurements(db) {
  const { error } = await db.rpc("purge_expired_booking_measurement");
  if (error)
    throw new JourneyError("Measurement retention maintenance failed.", 503);
  return { status: "completed" };
}

function dueMessages(db, stale) {
  return db.from("booking_journey_messages")
    .select("id,booking_id")
    .or(`and(status.in.(pending,failed),attempts.lt.5),and(status.eq.sending,claimed_at.lte.${stale})`)
    .order("created_at", { ascending: true });
}

async function processCalendarRetries(db, deliver, stale) {
  const settings = calendarSettings();
  if (settings.status !== "ready") return { status: settings.status, processed: 0 };
  let processed = 0;
  try {
    // No historical queue replay. The delivery check also rejects past
    // service dates and re-reads the latest appointment after claiming.
    const { data, error } = await dueMessages(db, stale)
      .eq("kind", "calendar_sync").eq("payload->>channel", "calendar")
      .gte("created_at", settings.from).limit(3);
    if (error) return { status: "needs_review", processed };
    let failed = false;
    for (const row of data || []) {
      const results = await deliver(db, row.booking_id, row.id);
      if (results?.some(r => r.status === "failed" || r.status === "deferred")) failed = true;
      processed++;
    }
    return { status: failed ? "needs_review" : "completed", processed };
  } catch {
    // The optional calendar pass must never expose provider details or
    // fail the scheduled processing of notifications and measurements.
    return { status: "needs_review", processed };
  }
}

export async function processDueBookingJourneys(
  db,
  {
    perform = performAdminAction,
    deliver = deliverJourneyMessages,
    now = new Date(),
    deliverRequestNotifications = deliverBookingRequestNotifications,
    deliverMeasurements = deliverBookingMeasurements,
    purgeMeasurements = purgeExpiredBookingMeasurements,
    deliverGa4 = deliverGa4Measurements,
    purgeGa4 = purgeExpiredGa4Measurements,
  } = {},
) {
  const results = [];
  // Only new, explicitly agreed deposit offers participate. Historic offers
  // and free website requests never trigger payment reminders.
  const { data: offers, error: offerError } = await db.from("booking_journeys")
    .select("booking_id,revision,hold_until,reminder_sent_at,snapshot,customer_request")
    .eq("state", "offered").eq("snapshot->>paymentPlan", "deposit_after_agreement")
    .is("customer_request", null).order("hold_until", { ascending: true }).limit(10);
  if (offerError) throw new JourneyError("Could not load agreed deposit offers.", 503);
  for (const j of offers || []) {
    const remaining = new Date(j.hold_until).getTime() - now.getTime();
    const windowHours = Number(j.snapshot?.paymentWindowHours || 48);
    const operation = remaining <= 0 ? "expire" :
      !j.reminder_sent_at && remaining <= windowHours * 3600000 / 2 && remaining > 31 * 60000 ? "remind" : null;
    if (!operation) continue;
    try {
      await perform(db, j.booking_id, { operation, revision: j.revision }, "worker");
      results.push({ id: j.booking_id, status: `${operation}_queued` });
    } catch (error) { results.push({ id: j.booking_id, status: "needs_review", error: error.message }); }
  }
  const nextLondonDay = new Date(`${londonToday(now)}T12:00:00Z`);
  nextLondonDay.setUTCDate(nextLondonDay.getUTCDate() + 1);
  for (const [state, field] of [
    ["confirmed", "snapshot"],
    ["change_pending", "previous_snapshot"],
  ]) {
    const { data: appointments, error: ae } = await db
      .from("booking_journeys")
      .select("booking_id,revision")
      .eq("state", state)
      .is("appointment_reminder_sent_at", null)
      .eq(`${field}->>date`, nextLondonDay.toISOString().slice(0, 10))
      .order("booking_id", { ascending: true })
      .limit(5);
    if (ae)
      throw new JourneyError("Could not load appointment reminders.", 503);
    for (const j of appointments || []) {
      try {
        await perform(
          db,
          j.booking_id,
          { operation: "appointment_reminder", revision: j.revision },
          "worker",
        );
        results.push({
          id: j.booking_id,
          status: "appointment_reminder_queued",
        });
      } catch (error) {
        results.push({
          id: j.booking_id,
          status: "needs_review",
          error: error.message,
        });
      }
    }
  }
  const stale = new Date(now.getTime() - 10 * 60000).toISOString();
  // Filter before applying the limit. The kind is non-null, so legacy email
  // rows with no payload channel stay eligible even while Calendar is enabled.
  const { data: messages, error: me } = await dueMessages(db, stale)
    .neq("kind", "calendar_sync").limit(20);
  if (me) throw new JourneyError("Could not load message retries.", 503);
  for (const m of messages || []) await deliver(db, m.booking_id, m.id);
  let requestNotifications;
  try {
    requestNotifications = await deliverRequestNotifications(db, {
      limit: 12,
    });
  } catch (error) {
    const code = safeOperationalCode(
      error,
      "booking_request_notification_worker_failed",
    );
    console.error("[booking-worker] request notification delivery deferred", code);
    requestNotifications = { status: "needs_review", code };
  }
  // The existing protected follow-up scheduler invokes this worker every ten
  // minutes. The purge RPC is idempotent, so this gives retention a durable
  // schedule without introducing another public endpoint or cron secret.
  const measurementMaintenance = await purgeMeasurements(db);
  let ga4Measurement;
  try {
    await purgeGa4(db);
    ga4Measurement = await deliverGa4(db);
  } catch {
    // No raw database/provider errors (or secrets) in logs; optional GA4 must
    // not interrupt the existing Ads worker or business notifications.
    console.warn('[booking-worker] GA4 measurement deferred');
    ga4Measurement = { status: 'needs_review', code: 'ga4_worker_failed' };
  }
  const measurement = await deliverMeasurements(db);
  const calendar = await processCalendarRetries(db, deliver, stale);
  return {
    results,
    calendar,
    requestNotifications,
    measurement,
    measurementMaintenance,
    ga4Measurement,
  };
}
