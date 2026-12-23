import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fakeBookingCalendar, createdAt, destination } from "./fakeBookingCalendar.js";
import { calendarEvent, ownerBookingText, sendBookingTelegram, syncBookingCalendar } from "../../../api/_lib/bookingIntegrations.js";

const booking = { full_name: "Synthetic Customer", booking_ref: "E11AA251026", phone: "EXAMPLE ONLY" };
const snapshot = { service: "Carpet cleaning", items: "Two bedrooms", date: "2026-10-25", time: "09:00–11:00", address: "Synthetic address", postcode: "E1 1AA", totalPence: 10000 };
const journey = { booking_id: "22222222-2222-4222-8222-222222222222", revision: 2, state: "confirmed", paid_pence: 3000, refunded_pence: 0, snapshot };
const payload = { kind: "confirmation", name: booking.full_name, reference: booking.booking_ref, journey, payment: { method: "bank_transfer" } };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(createdAt)); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("independent owner and calendar notifications", () => {
  it("distinguishes a received deposit from an enquiry without exposing the private customer link", () => {
    const text = ownerBookingText(payload);
    expect(text).toContain("DEPOSIT PAID — BOOKING CONFIRMED");
    expect(text).toContain("bank transfer");
    expect(text).toContain("£70.00");
    expect(text).not.toContain("token=");
  });
  it("routes tests only to the test Telegram chat", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "synthetic-secret");
    vi.stubEnv("TELEGRAM_CHAT_ID", "live-chat");
    vi.stubEnv("BOOKING_JOURNEY_TEST_TELEGRAM_CHAT_ID", "test-chat");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }));
    await sendBookingTelegram(payload, { test: true });
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.chat_id).toBe("test-chat");
    expect(body.text).toContain("[TEST]");
    expect(body.parse_mode).toBeUndefined();
  });
  it("does not fall back to the live Telegram destination or expose tokens on failure", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "synthetic-secret");
    vi.stubEnv("TELEGRAM_CHAT_ID", "live-chat");
    vi.stubEnv("BOOKING_JOURNEY_TEST_TELEGRAM_CHAT_ID", "");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("https://api.telegram.org/botsynthetic-secret")));
    await expect(sendBookingTelegram(payload, { test: true })).rejects.toThrow("Test Telegram destination");
    expect(fetch).not.toHaveBeenCalled();
    await expect(sendBookingTelegram(payload)).rejects.toThrow("Telegram could not be reached");
  });
  it("uses a stable private calendar event, London time and the accepted appointment during changes", () => {
    expect(calendarEvent(booking, { ...journey, state: "offered" })).toBeNull();
    const event = calendarEvent(booking, journey);
    expect(event.start).toEqual({ dateTime: "2026-10-25T09:00:00", timeZone: "Europe/London" });
    expect(event.id).toMatch(/^[0-9a-v]+$/);
    expect(event.visibility).toBe("private");
    expect(event.attendees).toBeUndefined();
    expect(event.description).toContain("not the full cleaning duration");
    expect(calendarEvent(booking, { ...journey, state: "change_pending", previous_snapshot: snapshot, snapshot: { ...snapshot, date: "2026-10-26" } }).start).toEqual(event.start);
    expect(calendarEvent(booking, { ...journey, state: "cancelled" })).toMatchObject({ id: event.id, status: "cancelled" });
  });
  it.each([
    ["BOOKING_CALENDAR_ENABLED", undefined],
    ["BOOKING_CALENDAR_ENABLED", "yes"],
    ["BOOKING_CALENDAR_SYNC_FROM", ""],
    ["BOOKING_CALENDAR_SYNC_FROM", "2026-02-31T12:00:00Z"],
    ["BOOKING_CALENDAR_SYNC_FROM", "2026-09-08T12:00:01Z"],
    ["BOOKING_CALENDAR_ID", destination.toUpperCase()],
    ["BOOKING_CALENDAR_TEST_ID", ""],
    ["BOOKING_CALENDAR_TEST_ID", "primary"],
    ["BOOKING_CALENDAR_TEST_ID", "user@example.invalid"],
    ["BOOKING_CALENDAR_PRIVATE_KEY", ""],
  ])("leaves work unclaimed for unsafe or missing %s (%s)", async (key, value) => {
    fakeBookingCalendar();
    vi.stubEnv(key, value);
    await expect(syncBookingCalendar(booking, journey, { createdAt })).resolves.toBe("deferred");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("always selects the separate test calendar in hosted preview", async () => {
    fakeBookingCalendar();
    vi.stubEnv("BOOKING_JOURNEY_MODE", "live");
    vi.stubEnv("VERCEL_ENV", "preview");
    await expect(syncBookingCalendar(booking, journey, { createdAt })).resolves.toBe("create");
    expect(fetch.mock.calls.at(-1)[0]).toContain(encodeURIComponent(destination));
  });

  it.each(["confirmed", "completed", "draft", "offered", "expired", "payment_review"])("skips historical or ineligible %s events without any API calls", async state => {
    fakeBookingCalendar();
    const date = state === "confirmed" ? "2026-09-08" : "2026-10-25";
    vi.setSystemTime(new Date("2026-09-08T23:01:00Z")); // Already 9 September in London.
    const record = { ...journey, state, snapshot: { ...snapshot, date } };
    await expect(syncBookingCalendar(booking, record, { createdAt })).resolves.toBe("skip");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["2027-03-28", "01:15–03:00"],
    ["2026-10-25", "00:30–01:45"],
    ["2027-02-29", "09:00–11:00"],
    ["2027-04-12", "11:00–10:00"],
    ["2027-04-12", "25:00–27:00"],
  ])("holds invalid or ambiguous London time %s %s for review", (date, time) => {
    expect(() => calendarEvent(booking, { ...journey, snapshot: { ...snapshot, date, time } })).toThrow();
  });

  it.each([0, 3000])("creates one private event with %i pence paid, recovers a lost response, moves and cancels it once", async paid_pence => {
    const api = fakeBookingCalendar();
    const record = { ...journey, paid_pence, snapshot: { ...snapshot, paymentPlan: paid_pence ? "deposit_after_agreement" : "after_clean" } };
    const sync = data => syncBookingCalendar(booking, data, { createdAt });
    api.loseResponse = true;
    await expect(sync(record)).rejects.toThrow("interrupted");
    expect(await sync(record)).toBe("unchanged");
    const [event] = api.events.values();
    expect(event.reminders.useDefault).toBe(false);
    for (const value of [booking.full_name, booking.phone, booking.booking_ref, snapshot.service, snapshot.address,
      snapshot.items, snapshot.postcode, "token=", "£", "attendees", "location"]) expect(JSON.stringify(event)).not.toContain(value);
    const changed = { ...record, revision: 3, snapshot: { ...record.snapshot, date: "2027-04-10" } };
    expect(await sync(changed)).toBe("update");
    expect(await sync(record)).toBe("unchanged");
    expect(api.events.get(event.id).start).toEqual({ dateTime: "2027-04-10T09:00:00", timeZone: "Europe/London" });
    const cancelled = { ...changed, revision: 4, state: "cancelled" };
    expect(await sync(cancelled)).toBe("cancel");
    expect(await sync(cancelled)).toBe("unchanged");
    expect(api.events.size).toBe(1);
    expect(api.events.get(event.id).status).toBe("cancelled");
    expect(api.writes).toEqual(["POST", "PUT", "DELETE"]);
  });

  it("will not insert a cancellation, overwrite unrelated events or write without an ETag", async () => {
    const api = fakeBookingCalendar();
    const cancel = () => syncBookingCalendar(booking, { ...journey, state: "cancelled" }, { createdAt });
    expect(await cancel()).toBe("unchanged");
    const event = calendarEvent(booking, journey);
    api.events.set(event.id, { id: event.id, etag: '"other"' });
    await expect(cancel()).rejects.toThrow("ownership");
    api.events.set(event.id, event);
    await expect(cancel()).rejects.toThrow("version");
    api.events.set(event.id, { ...event, etag: '"v1"', attendees: [{}] });
    await expect(cancel()).rejects.toThrow("guests");
    expect(api.writes).toEqual([]);
  });

  it.each([409, 412, 429, 503])("checks the latest event again after HTTP %i", async status => {
    const api = fakeBookingCalendar();
    const sync = data => syncBookingCalendar(booking, data, { createdAt });
    expect(await sync(journey)).toBe("create");
    const newer = { ...journey, revision: 3 };
    api.rejectNext = status;
    await expect(sync(newer)).rejects.toThrow(`Calendar update failed (${status})`);
    expect(await sync(newer)).toBe("update");
    expect(api.writes).toEqual(["POST", "PUT"]);
  });
});
