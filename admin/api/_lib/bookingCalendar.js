// Pure scheduling decisions. Keep Google credentials and requests in bookingIntegrations.
const timeZone = "Europe/London";
const londonDate = new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
});
const londonTime = new Intl.DateTimeFormat("en-GB", {
  timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});

export function londonToday(now = new Date()) {
  return londonDate.format(now);
}

function arrivalTime(date, time) {
  const dateTime = `${date}T${time}:00`;
  // London is UTC or UTC+1. On clock-change days a local time can be
  // missing or occur twice. Leave those appointments for manual review.
  const utc = Date.parse(`${dateTime}Z`);
  if ([utc, utc - 3600000].filter(t => londonTime.format(t) === time).length !== 1)
    throw new Error("Check the London clock change before syncing this appointment.");
  return { dateTime, timeZone };
}

// Keep the booking argument for existing callers. No contact, payment,
// address, free text or private customer link belongs in this event.
export function calendarEvent(_booking, journey, now = new Date()) {
  if (!["confirmed", "change_pending", "cancelled"].includes(journey?.state)) return null;
  const appointment = journey.state === "confirmed" ? journey.snapshot
    : journey.previous_snapshot || (journey.state === "cancelled" ? journey.snapshot : null);
  if (!appointment) return null;
  const { date, time } = appointment;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date)
    throw new Error("Check the calendar appointment date.");
  if (date < londonToday(now)) return null;
  const window = /^([01]\d:[0-5]\d|2[0-3]:[0-5]\d)\s*[-–]\s*([01]\d:[0-5]\d|2[0-3]:[0-5]\d)$/.exec(time);
  if (!window || window[1] >= window[2]) throw new Error("Check the calendar arrival window.");
  const { booking_id: id, revision } = journey;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) || !Number.isSafeInteger(revision) || revision < 0)
    throw new Error("Check the booking ID and revision before syncing.");
  return {
    id: `vve${id.replaceAll("-", "")}`,
    status: journey.state === "cancelled" ? "cancelled" : "confirmed",
    summary: "VVE Clean · Arrival window",
    description: `Arrival window only, not the full cleaning duration.\nhttps://admin.vveclean.co.uk/bookings/${id}`,
    start: arrivalTime(date, window[1]),
    end: arrivalTime(date, window[2]),
    visibility: "private",
    reminders: { useDefault: false },
    extendedProperties: { private: { vveBookingId: id, vveRevision: String(revision) } },
  };
}

export function calendarAction(event, prior = null) {
  if (!event) return "skip";
  const cancelling = event.status === "cancelled";
  if (!prior) return cancelling ? "unchanged" : "create";
  // A deleted event may only contain its ID and status. Never recreate it
  // on a stale retry, or overwrite an event we can't prove belongs to us.
  if (prior.status === "cancelled" && cancelling) return "unchanged";
  const current = event.extendedProperties.private;
  const saved = prior.extendedProperties?.private;
  if (saved?.vveBookingId !== current.vveBookingId || !/^\d+$/.test(saved.vveRevision))
    throw new Error("Calendar event ownership or revision could not be verified.");
  if (Number(saved.vveRevision) > Number(current.vveRevision)) return "unchanged";
  if (prior.status === "cancelled") throw new Error("Calendar event was removed. Check the booking before retrying.");
  if (!cancelling && saved.vveRevision === current.vveRevision) return "unchanged";
  if (!prior.etag || prior.attendees?.length || prior.attendeesOmitted)
    throw new Error("Check the calendar event version and guests before retrying.");
  return cancelling ? "cancel" : "update";
}
