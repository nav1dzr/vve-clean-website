import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bookingMeasurementSelection, createGoogleDataManagerAdapter, dataManagerMeasurementPayload,
  deliverBookingMeasurements,
} from '../../api/_lib/depositMeasurement.js';

const start = '2026-11-03T18:00:00.000Z';
const activation = '2026-12-17T00:00:00.000Z';
const earlier = '2026-12-16T23:59:59.999Z';
const provider = 'google_data_manager';
const booking = '22222222-2222-4222-8222-222222222222';
const request = (extra = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', booking_id: booking,
  event_name: 'booking_request_submitted', event_key: 'booking:' + booking + ':booking_request_submitted',
  provider, status: 'sending', created_at: start, occurred_at: start, is_test: false, canonical_event_version: 2,
  consent: { advertising: true, version: 'fixture', recorded_at: start },
  attribution: { gclid: 'fixture.click' }, match_data: { email_sha256: 'f'.repeat(64) },
  amount_pence: null, currency: null, payment_type: null, payment_external_id: null,
  ...extra,
});
const deposit = (extra = {}) => request({
  id: '33333333-3333-4333-8333-333333333333', event_name: 'deposit_paid',
  event_key: 'booking:' + booking + ':deposit_paid',
  occurred_at: activation, created_at: activation, amount_pence: 3000, currency: 'gbp',
  payment_type: 'stripe_deposit', payment_external_id: 'cs_live_fixture',
  ...extra,
});
const claim = 'claim_booking_request_and_deposit_measurements';
const eligible = 'booking_deposit_measurement_eligible';

beforeEach(() => {
  for (const [name, value] of Object.entries({
    BOOKING_MEASUREMENT_SCOPE: 'request_and_deposit', BOOKING_MEASUREMENT_MATCHING: 'click_id_only',
    BOOKING_MEASUREMENT_REQUEST_SINCE: start, BOOKING_MEASUREMENT_DEPOSIT_SINCE: activation,
    BOOKING_MEASUREMENT_MODE: 'live', VERCEL_ENV: 'production',
    GOOGLE_ADS_CUSTOMER_ID: '1234567890', GOOGLE_DATA_MANAGER_CLIENT_ID: 'fixture',
    GOOGLE_DATA_MANAGER_CLIENT_SECRET: 'fixture', GOOGLE_DATA_MANAGER_REFRESH_TOKEN: 'fixture',
    GOOGLE_ADS_BOOKING_REQUEST_SUBMITTED_CONVERSION_ACTION_ID: '111',
    GOOGLE_ADS_DEPOSIT_CONVERSION_ACTION_ID: '222',
    GOOGLE_ADS_BOOKING_CONFIRMED_CONVERSION_ACTION_ID: '', GOOGLE_ADS_BOOKING_REQUEST_QUALIFIED_CONVERSION_ACTION_ID: '',
  })) vi.stubEnv(name, value);
  // Even if an injected mock is accidentally omitted, no external call may leave the test.
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('unexpected network call'); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function fixture(row = deposit()) {
  const current = {
    measurement_advertising_consent: true, measurement_consent_version: 'fixture',
    measurement_consent_recorded_at: start, measurement_is_test: false,
  };
  const check = vi.fn(async () => ({ data: true }));
  const db = {
    rpc: vi.fn(async (name, params) => {
      if (name === claim) return { data: ['sending', 'submitted'].includes(row.status) ? [{ ...row }] : [] };
      if (name === eligible) return check(params);
      throw Error('unexpected RPC');
    }),
    from(table) {
      let patch;
      const query = {
        select: () => query, eq: () => query,
        update(value) { patch = value; return query; },
        async maybeSingle() { return { data: table === 'bookings' ? current : row }; },
        then(resolve) {
          Object.assign(row, patch);
          return Promise.resolve({ data: [{ id: row.id }] }).then(resolve);
        },
      };
      return query;
    },
  };
  const ok = data => ({ ok: true, json: async () => data });
  const fetchFn = vi.fn(async (url, init) => {
    if (url.endsWith('/token')) return ok({ access_token: 'fixture' });
    if (url.includes('requestStatus:retrieve')) return ok({
      requestStatusPerDestination: [{ requestStatus: 'SUCCESS', eventsIngestionStatus: { recordCount: '1' } }],
    });
    return ok(JSON.parse(init.body).validateOnly ? {} : { requestId: 'fixture' });
  });
  return { row, current, db, check, fetchFn, ok, run: () => deliverBookingMeasurements(db, { fetchFn }) };
}

describe('opt-in booking request and agreed deposit reporting', () => {
  it('keeps the request cutoff, accepts equal dates and permits reverting to requests only', () => {
    expect(bookingMeasurementSelection()).toEqual({
      scope: 'request_and_deposit', matching: 'click_id_only', cutoff: start, depositCutoff: activation,
    });
    vi.stubEnv('BOOKING_MEASUREMENT_DEPOSIT_SINCE', start);
    expect(bookingMeasurementSelection()?.depositCutoff).toBe(start);
    vi.stubEnv('BOOKING_MEASUREMENT_SCOPE', 'request_only');
    expect(() => dataManagerMeasurementPayload(deposit())).toThrow('measurement_selection_rejected');
    expect(bookingMeasurementSelection({ BOOKING_MEASUREMENT_DEPOSIT_SINCE: activation })).toBeNull();
  });

  it.each([
    ['BOOKING_MEASUREMENT_DEPOSIT_SINCE', ''],
    ['BOOKING_MEASUREMENT_DEPOSIT_SINCE', '2026-12-32T00:00:00.000Z'],
    ['BOOKING_MEASUREMENT_DEPOSIT_SINCE', '2026-10-01T00:00:00.000Z'],
    ['BOOKING_MEASUREMENT_REQUEST_SINCE', ''],
    ['BOOKING_MEASUREMENT_MATCHING', 'hashes'],
    ['GOOGLE_ADS_DEPOSIT_CONVERSION_ACTION_ID', ''],
    ['GOOGLE_ADS_DEPOSIT_CONVERSION_ACTION_ID', '111'],
    ['GOOGLE_ADS_DEPOSIT_CONVERSION_ACTION_ID', '0111'],
    ['GOOGLE_ADS_BOOKING_REQUEST_SUBMITTED_CONVERSION_ACTION_ID', ''],
    ['GOOGLE_ADS_BOOKING_CONFIRMED_CONVERSION_ACTION_ID', '222'],
    ['GOOGLE_ADS_BOOKING_REQUEST_QUALIFIED_CONVERSION_ACTION_ID', '222'],
    ['BOOKING_MEASUREMENT_MODE', 'disabled'],
    ['VERCEL_ENV', 'preview'],
  ])('does not claim or dispatch with %s = %s', async (name, value) => {
    vi.stubEnv(name, value);
    const f = fixture();
    expect((await f.run()).status).toBe('disabled');
    expect(f.db.rpc).not.toHaveBeenCalled();
    expect(f.fetchFn).not.toHaveBeenCalled();
  });

  it('continues sending earlier requests without a payment value, hashes or any deposit query', async () => {
    const f = fixture(request());
    expect((await f.run()).submitted).toBe(1);
    expect(f.db.rpc).toHaveBeenCalledExactlyOnceWith(claim, { p_since: start, p_deposit_since: activation, p_limit: 10 });
    const body = JSON.parse(f.fetchFn.mock.calls[2][1].body);
    expect(body.destinations[0].productDestinationId).toBe('111');
    expect(body.events[0]).not.toHaveProperty('conversionValue');
    expect(body.events[0]).not.toHaveProperty('userData');
  });

  it.each([
    ['stripe_deposit', 'cs_live_fixture', 'cs_live_fixture'],
    ['bank_transfer_deposit', null, 'booking:' + booking + ':deposit_paid'],
  ])('preflights, uploads once and polls %s with only a click ID', async (payment_type, payment_external_id, transactionId) => {
    const f = fixture(deposit({ payment_type, payment_external_id, attribution: { wbraid: 'fixture.w' } }));
    expect((await f.run()).submitted).toBe(1);
    expect(f.db.rpc).toHaveBeenCalledWith(claim, { p_since: start, p_deposit_since: activation, p_limit: 10 });
    expect(f.check).toHaveBeenCalledWith({ p_outbox_id: f.row.id, p_deposit_since: activation });
    expect(f.check.mock.calls.length).toBeGreaterThanOrEqual(2);
    const preflight = JSON.parse(f.fetchFn.mock.calls[1][1].body);
    const sent = JSON.parse(f.fetchFn.mock.calls[2][1].body);
    expect(preflight).toEqual({ ...sent, validateOnly: true });
    expect(sent.validateOnly).toBe(false);
    expect(sent.destinations[0].productDestinationId).toBe('222');
    expect(sent.events).toEqual([{
      adIdentifiers: { wbraid: 'fixture.w' }, eventTimestamp: activation, transactionId,
      conversionValue: 30, currency: 'GBP', eventSource: 'WEB',
    }]);
    expect(sent).not.toHaveProperty('encoding');
    f.check.mockClear();
    expect((await f.run()).delivered).toBe(1);
    expect(f.check).not.toHaveBeenCalled();
    expect((await f.run()).status).toBe('idle');
    expect(f.fetchFn.mock.calls.filter(([url]) => url.includes('events:ingest'))).toHaveLength(2);
  });

  it.each([
    { event_name: 'booking_confirmed' }, { event_name: 'booking_request_qualified' },
    { event_name: 'invoice_paid' }, { is_test: true }, { is_test: undefined },
    { provider: 'google_ads_offline' }, { provider: 'ga4' }, { event_key: request().event_key },
    { canonical_event_version: 1 }, { payment_external_id: ['cs_live_fixture'] },
    { created_at: earlier }, { occurred_at: earlier }, { amount_pence: 1 },
    { amount_pence: '3000' }, { amount_pence: 18574 }, { currency: 'usd' },
    { payment_type: 'stripe_invoice' }, { payment_external_id: 'cs_test_fixture' },
    { payment_external_id: 'cs_live_' }, { payment_external_id: 'pi_fixture' },
    { payment_type: 'bank_transfer_deposit', payment_external_id: 'private bank reference' },
  ])('rechecks the claimed record %j before any mutation or provider call', async extra => {
    const f = fixture(deposit(extra));
    await expect(f.run()).rejects.toThrow('measurement_claim_scope_mismatch');
    expect(() => dataManagerMeasurementPayload(f.row)).toThrow('measurement_selection_rejected');
    expect(f.fetchFn).not.toHaveBeenCalled();
    expect(f.row.status).toBe('sending');
  });

  it('rejects unapproved consent and never falls back to hashes for a missing click', async () => {
    const f = fixture(deposit({ attribution: {} }));
    expect((await f.run()).suppressed).toBe(1);
    expect(f.fetchFn).not.toHaveBeenCalled();
    expect(() => dataManagerMeasurementPayload(deposit({ consent: { advertising: false } }))).toThrow('measurement_consent_unavailable');
  });

  it('refuses direct deposit dispatch without a database even with a caller-supplied guard', async () => {
    const { fetchFn } = fixture();
    await expect(createGoogleDataManagerAdapter({ fetchFn }).send(deposit(), { beforeLive: vi.fn() }))
      .rejects.toThrow('request_preflight_eligibility_guard_missing');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fails closed if the new claim function is absent', async () => {
    const f = fixture();
    f.db.rpc.mockResolvedValueOnce({ error: { code: '42883' } });
    await expect(f.run()).rejects.toThrow('measurement_outbox_claim_failed');
    expect(f.db.rpc).toHaveBeenCalledTimes(1);
    expect(f.fetchFn).not.toHaveBeenCalled();
  });

  it.each([false, null, 1, 'true'])('requires explicit true from the original payment check: %j', async data => {
    const f = fixture();
    f.check.mockResolvedValue({ data });
    expect((await f.run()).suppressed).toBe(1);
    expect(f.row.last_error).toBe('deposit_no_longer_eligible');
    expect(f.fetchFn).not.toHaveBeenCalled();
  });

  it('handles a verification error before any upload as retryable', async () => {
    const f = fixture();
    f.check.mockResolvedValue({ error: { code: '42883' } });
    expect((await f.run()).failed).toBe(1);
    expect(f.fetchFn).not.toHaveBeenCalled();
  });

  it.each(['payment', 'consent', 'action', 'cutoff', 'warning', 'click', 'session'])('stops if %s changes after validation', async change => {
    const f = fixture();
    f.fetchFn.mockResolvedValueOnce(f.ok({ access_token: 'fixture' })).mockImplementationOnce(async () => {
      if (change === 'payment') f.check.mockResolvedValue({ data: false });
      if (change === 'click') f.row.attribution = { gclid: 'other' };
      if (change === 'session') f.row.payment_external_id = 'cs_live_other';
      if (change === 'consent') f.current.measurement_consent_withdrawn_at = activation;
      if (change === 'action') vi.stubEnv('GOOGLE_ADS_DEPOSIT_CONVERSION_ACTION_ID', '333');
      if (change === 'cutoff') vi.stubEnv('BOOKING_MEASUREMENT_DEPOSIT_SINCE', earlier);
      return f.ok(change === 'warning' ? { fieldWarnings: [{ reason: 'fixture' }] } : {});
    });
    expect((await f.run()).suppressed).toBe(1);
    expect(f.fetchFn).toHaveBeenCalledTimes(2);
    expect(f.row.last_error).toMatch(/^request_preflight_/);
  });

  it('does not retry an uncertain submission', async () => {
    const f = fixture();
    f.fetchFn.mockResolvedValueOnce(f.ok({ access_token: 'fixture' })).mockResolvedValueOnce(f.ok({})).mockRejectedValueOnce(Error('timeout'));
    expect((await f.run()).suppressed).toBe(1);
    expect(f.row.next_attempt_at).toBeNull();
    expect(f.row.last_error).toBe('deposit_send_outcome_unknown');
    expect((await f.run()).status).toBe('idle');
  });

  it('keeps validation-only mode separate and verifies the ledger before validation', async () => {
    vi.stubEnv('BOOKING_MEASUREMENT_MODE', 'validate');
    const f = fixture();
    expect((await f.run()).validated).toBe(1);
    expect(f.fetchFn).toHaveBeenCalledTimes(2);
    expect(JSON.parse(f.fetchFn.mock.calls[1][1].body).validateOnly).toBe(true);
    expect(f.check).toHaveBeenCalled();
  });
});
