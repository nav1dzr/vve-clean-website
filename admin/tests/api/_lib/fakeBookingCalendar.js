import { generateKeyPairSync } from "node:crypto";
import { expect, vi } from "vitest";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
export const destination = "synthetic@group.calendar.google.com";
export const createdAt = "2026-09-08T12:00:00Z";

export function fakeBookingCalendar() {
  vi.stubEnv("BOOKING_JOURNEY_MODE", "test");
  vi.stubEnv("BOOKING_CALENDAR_ENABLED", "true");
  vi.stubEnv("BOOKING_CALENDAR_SYNC_FROM", "2026-09-08T11:30:00Z");
  vi.stubEnv("BOOKING_CALENDAR_TEST_ID", destination);
  vi.stubEnv("BOOKING_CALENDAR_ID", "other@group.calendar.google.com");
  vi.stubEnv("BOOKING_CALENDAR_SERVICE_ACCOUNT_EMAIL", "calendar@example.invalid");
  vi.stubEnv("BOOKING_CALENDAR_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }));
  const api = { events: new Map(), writes: [], loseResponse: false };
  const reply = (status, data) => ({ status, ok: status >= 200 && status < 300, json: async () => structuredClone(data) });
  vi.stubGlobal("fetch", vi.fn(async (url, request) => {
    const method = request.method || "GET";
    if (url === "https://oauth2.googleapis.com/token") {
      const [, payload] = request.body.get("assertion").split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url"));
      expect(claims.scope).toBe("https://www.googleapis.com/auth/calendar.events");
      expect(claims.sub).toBeUndefined();
      return reply(200, { access_token: "synthetic-token" });
    }
    const endpoint = new URL(url);
    expect(endpoint.origin).toBe("https://www.googleapis.com");
    expect(endpoint.pathname.startsWith(`/calendar/v3/calendars/${encodeURIComponent(destination)}/events`)).toBe(true);
    expect(request.headers.Authorization).toBe("Bearer synthetic-token");
    const body = request.body ? JSON.parse(request.body) : null;
    const id = method === "POST" ? body.id : endpoint.pathname.split("/").at(-1);
    const prior = api.events.get(id);
    if (method === "GET") return prior ? reply(200, prior) : reply(404);
    expect(endpoint.searchParams.get("sendUpdates")).toBe("none");
    if (method === "POST" && prior) return reply(409);
    if (method !== "POST" && (!prior || request.headers["If-Match"] !== prior.etag)) return reply(412);
    if (api.rejectNext) {
      const status = api.rejectNext;
      api.rejectNext = null;
      return reply(status, { error: "private provider response" });
    }
    api.writes.push(method);
    if (method === "DELETE") api.events.set(id, { id, status: "cancelled" });
    else api.events.set(id, { ...body, etag: `"v${api.writes.length}"` });
    api.afterWrite?.();
    if (api.loseResponse) {
      api.loseResponse = false;
      throw new Error("synthetic-token private details");
    }
    return reply(method === "DELETE" ? 204 : 200, api.events.get(id));
  }));
  return api;
}
