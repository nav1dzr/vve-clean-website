import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { processDueBookingJourneys } from "../../api/_lib/bookingJourneyWorker.js";

beforeEach(() => {
  vi.stubEnv("GA4_BOOKING_MEASUREMENT_MODE", "disabled");
  vi.stubEnv("BOOKING_CALENDAR_ENABLED", "");
});
function enableCalendar() {
  vi.stubEnv("BOOKING_CALENDAR_ENABLED", "true");
  vi.stubEnv("BOOKING_CALENDAR_SYNC_FROM", "2026-09-08T09:10:00Z");
  vi.stubEnv("BOOKING_JOURNEY_MODE", "test");
  vi.stubEnv("BOOKING_CALENDAR_ID", "");
  vi.stubEnv("BOOKING_CALENDAR_TEST_ID", "test@group.calendar.google.com");
  vi.stubEnv("BOOKING_CALENDAR_SERVICE_ACCOUNT_EMAIL", "test@example.invalid");
  vi.stubEnv("BOOKING_CALENDAR_PRIVATE_KEY", "test-only");
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

function workerDb(journeys, messages = []) {
  const db = {
    rpc: vi.fn(async () => ({ data: null, error: null })),
    from(table) {
      let filters = [],
        limit = Infinity,
        sort = "";
      const q = {
        select() {
          return q;
        },
        eq(k, v) {
          filters.push((r) =>
            k.includes("->>")
              ? r[k.split("->>")[0]]?.[k.split("->>")[1]] === v
              : r[k] === v,
          );
          return q;
        },
        neq(k, v) {
          filters.push((r) => r[k] != null && r[k] !== v);
          return q;
        },
        is(k, v) {
          filters.push((r) => r[k] === v);
          return q;
        },
        gte(k, v) {
          filters.push((r) => Date.parse(r[k]) >= Date.parse(v));
          return q;
        },
        gt(k, v) {
          filters.push((r) => r[k] > v);
          return q;
        },
        lte(k, v) {
          filters.push((r) => r[k] <= v);
          return q;
        },
        order(k) {
          sort = k;
          return q;
        },
        limit(n) {
          limit = n;
          return q;
        },
        or(expression) {
          expect(expression).toContain("status.eq.sending");
          expect(expression).toContain("claimed_at.lte.");
          filters.push(
            (r) =>
              (["pending", "failed"].includes(r.status) && r.attempts < 5) ||
              (r.status === "sending" &&
                r.claimed_at <= "2026-09-08T11:50:00.000Z"),
          );
          return q;
        },
        then(resolve, reject) {
          const rows = (table === "booking_journeys" ? journeys : messages)
            .filter((r) => filters.every((f) => f(r)))
            .sort((a, b) => String(a[sort]).localeCompare(String(b[sort])))
            .slice(0, limit);
          return Promise.resolve({ data: rows, error: null }).then(
            resolve,
            reject,
          );
        },
      };
      return q;
    },
  };
  return db;
}
describe("bounded booking worker", () => {
  it("needs no extra database table or RPC when GA4 is disabled by default", async () => {
    vi.stubEnv("GA4_BOOKING_MEASUREMENT_MODE", "");
    vi.stubEnv("GA4_MEASUREMENT_ID", "");
    vi.stubEnv("GA4_API_SECRET", "");
    const db = workerDb([]);
    const from = vi.spyOn(db, "from");
    const deliverMeasurements = vi.fn(async () => ({ status: "completed", processed: 1 }));
    const deliverRequestNotifications = vi.fn(async () => ({ claimed: 1, results: [{ status: "sent" }] }));
    const result = await processDueBookingJourneys(db, {
      perform: vi.fn(), deliver: vi.fn(), deliverRequestNotifications, deliverMeasurements,
      purgeMeasurements: vi.fn(async () => ({ status: "completed" })),
      now: new Date("2026-09-08T12:00:00Z"),
    });
    expect(result.ga4Measurement).toMatchObject({ status: "disabled", processed: 0 });
    expect(from.mock.calls.map(([table]) => table)).toEqual([
      "booking_journeys", "booking_journeys", "booking_journeys", "booking_journey_messages",
    ]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(deliverMeasurements).toHaveBeenCalledOnce();
    expect(deliverRequestNotifications).toHaveBeenCalledOnce();
  });

  it.each(["purge_expired_booking_ga4_measurement", "claim_booking_ga4_measurements"])("keeps Ads and notification delivery working when optional GA4 RPC %s fails", async failedRpc => {
    vi.stubEnv("GA4_BOOKING_MEASUREMENT_MODE", "validate");
    vi.stubEnv("GA4_MEASUREMENT_ID", "G-TEST1234");
    vi.stubEnv("GA4_API_SECRET", "test-only-placeholder");
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = workerDb([], [{ id: "pending-message", kind: "confirmation", booking_id: "booking-1", status: "pending", attempts: 0, created_at: "2026-09-08T10:00:00Z" }]);
    db.rpc.mockImplementation(async name => name === failedRpc
      ? { data: null, error: { message: "private database details", code: "PGRST202" } }
      : { data: [], error: null });
    const deliver = vi.fn(async () => {});
    const deliverRequestNotifications = vi.fn(async () => ({ claimed: 3, results: [{ channel: "customer_email", status: "sent" }, { channel: "business_email", status: "sent" }, { channel: "telegram", status: "sent" }] }));
    const deliverMeasurements = vi.fn(async () => ({ status: "completed", processed: 1 }));
    const result = await processDueBookingJourneys(db, {
      perform: vi.fn(), deliver, deliverRequestNotifications, deliverMeasurements,
      purgeMeasurements: vi.fn(async () => ({ status: "completed" })),
      now: new Date("2026-09-08T12:00:00Z"),
    });
    expect(deliver).toHaveBeenCalledExactlyOnceWith(db, "booking-1", "pending-message");
    expect(deliverRequestNotifications).toHaveBeenCalledExactlyOnceWith(db, { limit: 12 });
    expect(deliverMeasurements).toHaveBeenCalledExactlyOnceWith(db);
    expect(result.requestNotifications.claimed).toBe(3);
    expect(result.measurement).toEqual({ status: "completed", processed: 1 });
    expect(result.ga4Measurement).toEqual({ status: "needs_review", code: "ga4_worker_failed" });
    expect(db.rpc.mock.calls.some(([name]) => name === failedRpc)).toBe(true);
    expect(warning).toHaveBeenCalledWith("[booking-worker] GA4 measurement deferred");
    expect(JSON.stringify(warning.mock.calls)).not.toContain("private database details");
  });

  it("runs retention maintenance before measurement delivery through the scheduled worker", async () => {
    const order = [];
    const deliverRequestNotifications = vi.fn(async () => { order.push("request-notifications"); return { claimed: 0, results: [] }; });
    const purgeMeasurements = vi.fn(async () => { order.push("purge"); return { status: "completed" }; });
    const deliverMeasurements = vi.fn(async () => { order.push("deliver"); return { status: "disabled", processed: 0 }; });

    const result = await processDueBookingJourneys(workerDb([]), {
      perform: vi.fn(),
      deliver: vi.fn(),
      deliverRequestNotifications,
      purgeMeasurements,
      deliverMeasurements,
      now: new Date("2026-09-08T12:00:00Z"),
    });

    expect(order).toEqual(["request-notifications", "purge", "deliver"]);
    expect(deliverRequestNotifications).toHaveBeenCalledWith(expect.anything(), { limit: 12 });
    expect(result.measurementMaintenance).toEqual({ status: "completed" });
  });

  it("keeps measurement work running when request notification retry is deferred", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const deliverMeasurements = vi.fn(async () => ({ status: "disabled", processed: 0 }));
    const result = await processDueBookingJourneys(workerDb([]), {
      perform: vi.fn(),
      deliver: vi.fn(),
      deliverRequestNotifications: vi.fn(async () => {
        throw Object.assign(new Error("private database detail"), { code: "PGRST202" });
      }),
      purgeMeasurements: vi.fn(async () => ({ status: "completed" })),
      deliverMeasurements,
      now: new Date("2026-09-08T12:00:00Z"),
    });

    expect(deliverMeasurements).toHaveBeenCalledOnce();
    expect(result.requestNotifications).toEqual({
      status: "needs_review",
      code: "PGRST202",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private database detail");
    log.mockRestore();
  });

  it("selects tomorrow in London and uses the existing appointment during a pending change", async () => {
    const rows = [
      {
        booking_id: "confirmed",
        revision: 1,
        state: "confirmed",
        snapshot: { date: "2026-09-10" },
        appointment_reminder_sent_at: null,
      },
      {
        booking_id: "pending-old",
        revision: 2,
        state: "change_pending",
        snapshot: { date: "2026-09-12" },
        previous_snapshot: { date: "2026-09-10" },
        appointment_reminder_sent_at: null,
      },
      {
        booking_id: "proposed-only",
        revision: 2,
        state: "change_pending",
        snapshot: { date: "2026-09-10" },
        previous_snapshot: { date: "2026-09-12" },
        appointment_reminder_sent_at: null,
      },
      {
        booking_id: "cancelled",
        revision: 1,
        state: "cancelled",
        snapshot: { date: "2026-09-10" },
        appointment_reminder_sent_at: null,
      },
    ];
    const perform = vi.fn();
    await processDueBookingJourneys(workerDb(rows), {
      perform,
      deliver: vi.fn(),
      now: new Date("2026-09-08T23:30:00Z"),
    });
    expect(perform.mock.calls.map((c) => c[1]).sort()).toEqual([
      "confirmed",
      "pending-old",
    ]);
    expect(
      perform.mock.calls.every(
        (c) => c[2].operation === "appointment_reminder",
      ),
    ).toBe(true);
  });
  it("does not remind or expire old deposit offers", async () => {
    const rows = [
      { booking_id: "future-offer", state: "offered", hold_until: "2026-09-09T10:00:00Z", reminder_sent_at: null },
      { booking_id: "expired-offer", state: "offered", hold_until: "2026-09-07T10:00:00Z", reminder_sent_at: null },
    ];
    const perform = vi.fn(); const deliver = vi.fn();
    await processDueBookingJourneys(workerDb(rows), { perform, deliver, now: new Date("2026-09-08T12:00:00Z") });
    expect(perform).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
    expect(rows.every(r => r.state === "offered")).toBe(true);
  });
  it.each([
    ["false", ["legacy-email", "telegram"]],
    ["", ["legacy-email", "telegram"]],
    ["true", ["legacy-email", "telegram", "calendar-10", "calendar-11", "calendar-12"]],
  ])("applies the retry limit to eligible messages when Calendar is %s", async (enabled, expected) => {
    enableCalendar();
    vi.stubEnv("BOOKING_CALENDAR_ENABLED", enabled);
    const pending = { kind: "confirmation", status: "pending", attempts: 0 };
    const messages = [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...pending, id: `calendar-${i}`, booking_id: `booking-${i}`, kind: "calendar_sync",
        payload: { channel: "calendar" }, created_at: `2026-09-08T09:${String(i).padStart(2, "0")}:00Z`,
      })),
      { ...pending, id: "legacy-email", booking_id: "b1", payload: {}, created_at: "2026-09-08T10:00:00Z" },
      { ...pending, id: "telegram", booking_id: "b2", status: "failed", attempts: 1,
        payload: { channel: "telegram" }, created_at: "2026-09-08T10:01:00Z" },
    ];
    const deliver = vi.fn();
    await processDueBookingJourneys(workerDb([], messages), {
      perform: vi.fn(), deliver, now: new Date("2026-09-08T12:00:00Z"),
    });
    expect(deliver.mock.calls.map((call) => call[2])).toEqual(expected);
  });

  it("isolates a failed Calendar pass and does not expose the failure details", async () => {
    enableCalendar();
    const rows = ["calendar_sync", "confirmation"].map(kind => ({ id: kind, kind, booking_id: "b1",
      payload: { channel: kind === "calendar_sync" ? "calendar" : "email" },
      status: "pending", attempts: 0, created_at: "2026-09-08T11:00:00Z" }));
    const calls = [];
    const result = await processDueBookingJourneys(workerDb([], rows), {
      deliver: async (_db, _id, message) => {
        calls.push(message);
        if (message === "calendar_sync") throw new Error("private detail");
      },
      deliverRequestNotifications: async () => { calls.push("notifications"); },
      deliverMeasurements: async () => { calls.push("measurements"); },
      now: new Date("2026-09-08T12:00:00Z"),
    });
    expect(calls).toEqual(["confirmation", "notifications", "measurements", "calendar_sync"]);
    expect(result.calendar).toEqual({ status: "needs_review", processed: 0 });
    expect(JSON.stringify(result)).not.toContain("private detail");
  });

  it("recovers a stale sending claim while leaving an active send and exhausted failure alone", async () => {
    const messages = [
      {
        id: "stale",
        booking_id: "b1",
        kind: "confirmation",
        status: "sending",
        attempts: 5,
        claimed_at: "2026-09-08T11:00:00.000Z",
        created_at: "2026-09-08T10:00:00Z",
      },
      {
        id: "active",
        booking_id: "b2",
        kind: "confirmation",
        status: "sending",
        attempts: 1,
        claimed_at: "2026-09-08T11:59:00.000Z",
        created_at: "2026-09-08T10:00:00Z",
      },
      {
        id: "exhausted",
        booking_id: "b3",
        kind: "confirmation",
        status: "failed",
        attempts: 5,
        created_at: "2026-09-08T10:00:00Z",
      },
    ];
    const deliver = vi.fn();
    await processDueBookingJourneys(workerDb([], messages), {
      perform: vi.fn(),
      deliver,
      now: new Date("2026-09-08T12:00:00Z"),
    });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0].slice(1)).toEqual(["b1", "stale"]);
  });
});

describe("agreed deposit reminders", () => {
  it("selects only an unpaid agreed offer halfway through its hold and closes an expired hold", async () => {
    const base = { state: "offered", revision: 1, snapshot: { paymentPlan: "deposit_after_agreement", paymentWindowHours: 48 }, customer_request: null, reminder_sent_at: null };
    const rows = [
      { ...base, booking_id: "due", hold_until: "2026-09-09T10:00:00Z" },
      { ...base, booking_id: "too-early", hold_until: "2026-09-10T10:00:00Z" },
      { ...base, booking_id: "already-sent", hold_until: "2026-09-09T10:00:00Z", reminder_sent_at: "sent" },
      { ...base, booking_id: "paid", state: "confirmed", hold_until: "2026-09-09T10:00:00Z" },
      { ...base, booking_id: "customer-change", customer_request: { kind: "cancel" }, hold_until: "2026-09-09T10:00:00Z" },
      { ...base, booking_id: "expired", hold_until: "2026-09-08T10:00:00Z" },
    ];
    const perform = vi.fn();
    await processDueBookingJourneys(workerDb(rows), { perform, deliver: vi.fn(), now: new Date("2026-09-08T12:00:00Z") });
    expect(perform.mock.calls.map(c => [c[1], c[2].operation])).toEqual([["expired", "expire"], ["due", "remind"]]);
  });
});
