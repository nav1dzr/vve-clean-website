import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// One Stripe account takes three kinds of payment, and all of them reach this
// webhook as `checkout.session.completed`:
//
//   1. a CRM booking-journey deposit (metadata journey=v1);
//   2. the website's own deposit checkout (booking details in metadata);
//   3. anything else — most importantly a Stripe Payment Link on a CRM invoice.
//
// Only the first two are bookings. An invoice payment used to fall into the
// website-deposit path and was saved as a paid "£30 deposit" booking with no
// customer, then announced to the business as a new booking. These tests run
// the real handler against an in-memory database so that cannot come back.

const constructEventMock = vi.fn();
const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'test' });
let db;

vi.mock('stripe', () => ({
  default: vi.fn(() => ({
    webhooks: { constructEvent: (...args) => constructEventMock(...args) },
    checkout: { sessions: { update: vi.fn().mockResolvedValue({}) } },
  })),
}));
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ verify: async () => true, sendMail: (...args) => sendMailMock(...args) }) },
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => db) }));

const { default: handler, isWebsiteDepositCheckout } = await import('../../api/stripe-webhook.js');

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';
const UNIQUE = { processed_stripe_events: 'event_id' };

// Enough of the Supabase client for the webhook's legacy path and the booking
// journey ledger. Unsupported filters match every row, which only widens reads.
function memoryDb(tables = {}) {
  let seq = 1;
  const store = { processed_stripe_events: [], bookings: [], customers: [], booking_journeys: [],
    booking_journey_messages: [], booking_journey_events: [], booking_journey_payments: [], ...tables };
  return {
    tables: store,
    from(table) {
      store[table] ||= [];
      let filters = [], mode = 'select', value = null, options = null, one = false;
      const q = {
        select() { return q; },
        eq(key, expected) { filters.push((row) => row[key] === expected); return q; },
        in(key, list) { filters.push((row) => list.includes(row[key])); return q; },
        or() { return q; }, ilike() { return q; }, is() { return q; }, neq() { return q; },
        order() { return q; }, limit() { return q; },
        update(patch) { mode = 'update'; value = patch; return q; },
        insert(row) { mode = 'insert'; value = row; return q; },
        upsert(row, opts) { mode = 'upsert'; value = row; options = opts; return q; },
        maybeSingle() { one = true; return q; },
        single() { one = true; return q; },
        then(resolve, reject) {
          let rows = store[table].filter((row) => filters.every((filter) => filter(row)));
          let error = null;
          if (mode === 'update') rows.forEach((row) => Object.assign(row, value));
          if (mode === 'insert') {
            const key = UNIQUE[table];
            if (key && store[table].some((row) => row[key] === value[key])) { error = { code: '23505' }; rows = []; }
            else { const row = { ...value }; store[table].push(row); rows = [row]; }
          }
          if (mode === 'upsert') {
            const key = options?.onConflict;
            const existing = key ? store[table].find((row) => row[key] === value[key]) : null;
            if (existing) { Object.assign(existing, value); rows = [existing]; }
            else { const row = { ...value }; store[table].push(row); rows = [row]; }
          }
          return Promise.resolve({ data: error ? null : structuredClone(one ? rows[0] || null : rows), error }).then(resolve, reject);
        },
      };
      return q;
    },
    // Mirrors the production apply_booking_journey function closely enough to
    // prove one payment is recorded once and the booking is updated with it.
    async rpc(name, p) {
      if (name !== 'apply_booking_journey') return { data: null, error: { code: 'unexpected_rpc' } };
      const journey = store.booking_journeys.find((row) => row.booking_id === p.p_booking_id);
      if (p.p_payment && store.booking_journey_payments.some((row) => row.external_id === p.p_payment.external_id))
        return { data: structuredClone(journey), error: null };
      if (journey.revision !== p.p_revision) return { data: null, error: { code: '40001' } };
      Object.assign(journey, p.p_patch, { revision: journey.revision + 1 });
      Object.assign(store.bookings.find((row) => row.id === p.p_booking_id), p.p_booking_patch);
      store.booking_journey_events.push({ event_type: p.p_event });
      if (p.p_payment) store.booking_journey_payments.push(p.p_payment);
      if (p.p_message) store.booking_journey_messages.push({ id: String(seq++), booking_id: p.p_booking_id,
        dedup_key: p.p_message.dedup_key, kind: p.p_message.kind, payload: p.p_message.payload,
        status: 'pending', attempts: 0, created_at: new Date().toISOString() });
      return { data: structuredClone(journey), error: null };
    },
  };
}

const makeRes = () => { const res = { statusCode: null, body: '', writeHead(status) { res.statusCode = status; }, end(body) { res.body = body || ''; } }; return res; };
const makeReq = () => ({ method: 'POST', headers: { 'stripe-signature': 'test-sig' },
  on(event, cb) { if (event === 'data') cb(Buffer.from('{}')); if (event === 'end') cb(); } });

async function deliver(event) {
  constructEventMock.mockReturnValue(event);
  const res = makeRes();
  await handler(makeReq(), res);
  return res;
}

const telegramAlerts = () => fetch.mock.calls.filter(([url]) => String(url).includes('api.telegram.org'));
const checkoutCompleted = (id, object) => ({ id, type: 'checkout.session.completed', livemode: false, created: 1795000000, data: { object } });

const invoicePayment = () => checkoutCompleted('evt_invoice_payment', {
  id: 'cs_test_invoice', object: 'checkout.session', mode: 'payment', payment_link: 'plink_test_invoice',
  payment_intent: 'pi_test_invoice', payment_status: 'paid', amount_total: 18500, currency: 'gbp',
  customer_details: { email: 'payer@example.invalid', name: 'Invoice Payer' }, metadata: {},
});

const WEBSITE_META = {
  service: 'End of tenancy', service_detail: '', price: '339', quote_mode: 'fixed', deposit: '30',
  fullName: 'Jane Smith', address: '12 High Street', postcode: 'E8 1AA', phone: '07700900000',
  email: 'jane@example.invalid', date: '2027-01-10', time: 'Flexible', message: '',
  booking_ref: 'E81AA100127', confirmation_token: 'confirmation-token', terms_accepted: 'true',
};
const websiteDeposit = (meta = {}, id = 'cs_test_website') => checkoutCompleted(`evt_${id}`, {
  id, object: 'checkout.session', mode: 'payment', payment_link: null, payment_intent: `pi_${id}`,
  payment_status: 'paid', amount_total: 3000, currency: 'gbp', metadata: { ...WEBSITE_META, ...meta },
});

beforeEach(() => {
  db = memoryDb();
  sendMailMock.mockClear();
  constructEventMock.mockReset();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => '', json: async () => ({}) }));
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_123');
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test');
  vi.stubEnv('GMAIL_SENDER', 'sender@example.invalid');
  vi.stubEnv('GMAIL_APP_PASSWORD', 'app-password');
  vi.stubEnv('BUSINESS_EMAIL', 'business@example.invalid');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'telegram-token');
  vi.stubEnv('TELEGRAM_CHAT_ID', '1');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
  vi.stubEnv('VERCEL_ENV', '');
  vi.stubEnv('GOOGLE_SHEETS_WEBHOOK_URL', '');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('stripe-webhook — standalone Stripe Payment Link receipts', () => {
  function expectNoBookingEffects() {
    expect(db.tables.bookings).toHaveLength(0);
    expect(db.tables.customers).toHaveLength(0);
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    expect(db.tables.booking_journey_events).toHaveLength(0);
    expect(db.tables.booking_journey_messages).toHaveLength(0);
    expect(db.tables.booking_measurement_outbox || []).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(fetch.mock.calls).toHaveLength(telegramAlerts().length);
  }

  function receiptText() {
    expect(telegramAlerts()).toHaveLength(1);
    return JSON.parse(telegramAlerts()[0][1].body).text;
  }

  it('sends a receipt using the verified currency and amount, payer, invoice number and Stripe reference', async () => {
    const event = invoicePayment();
    Object.assign(event.data.object, {
      amount_total: 18574,
      metadata: { price: '999', deposit: '30', invoice_number: 'INV-0042' },
      customer_details: { name: 'A & B <London>' },
    });
    const res = await deliver(event);

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ received: true });
    const text = receiptText();
    expect(text).toContain('£185.74');
    const payload = JSON.parse(telegramAlerts()[0][1].body);
    expect(payload.reply_markup.inline_keyboard[0][0]).toEqual({
      text: 'View payment in Stripe', url: 'https://dashboard.stripe.com/test/payments/pi_test_invoice',
    });
    if (payload.parse_mode === 'HTML') expect(text).toContain('A &amp; B &lt;London&gt;');
    else {
      expect(payload.parse_mode).toBeUndefined();
      expect(text).toContain('A & B <London>');
    }
    expect(text).toContain('INV-0042');
    expect(text).toMatch(/(?:pi|cs)_test_invoice/);
    expect(text).not.toMatch(/£30|999|deposit paid|new booking/i);
    expectNoBookingEffects();
  });

  it('announces a £185.74 invoice link once in production even with copied deposit fields', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const event = { ...invoicePayment(), livemode: true };
    Object.assign(event.data.object, {
      id: 'cs_live_invoice', payment_intent: 'pi_invoice', amount_total: 18574,
      invoice: 'in_example', metadata: { journey: 'v1', booking_id: BOOKING_ID,
        payment_kind: 'deposit', amount_pence: '3000', invoice_number: 'INV-0042' },
    });
    for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
      expect((await deliver({ ...event, type, id: 'evt_' + type })).statusCode).toBe(200);
    }
    const text = receiptText();
    expect(text).toContain('£185.74');
    expect(text).toContain('INV-0042');
    expect(text).not.toMatch(/£30|deposit paid|new booking/i);
    const payload = JSON.parse(telegramAlerts()[0][1].body);
    expect(payload.reply_markup.inline_keyboard[0][0].url).toBe('https://dashboard.stripe.com/payments/pi_invoice');
    expectNoBookingEffects();
  });

  it('accepts a locally signed Stripe fixture and rejects an altered body before Telegram', async () => {
    const { default: Stripe } = await vi.importActual('stripe');
    const { webhooks } = new Stripe('sk_test_local_fixture');
    const body = JSON.stringify(invoicePayment());
    const secret = 'whsec_local_fixture';
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    const signature = webhooks.generateTestHeaderString({ payload: body, secret });
    constructEventMock.mockImplementation((...args) => webhooks.constructEvent(...args));
    const request = (payload) => ({
      method: 'POST', headers: { 'stripe-signature': signature },
      on(event, cb) { if (event === 'data') cb(Buffer.from(payload)); if (event === 'end') cb(); },
    });
    const rejected = makeRes();
    await handler(request(body + ' '), rejected);
    expect(rejected.statusCode).toBe(400);
    expect(telegramAlerts()).toHaveLength(0);
    const accepted = makeRes();
    await handler(request(body), accepted);
    expect(accepted.statusCode).toBe(200);
    expect(receiptText()).toContain('£185');
    expectNoBookingEffects();
  });

  it('still sends an identifiable receipt when there is no payer or invoice metadata', async () => {
    const event = invoicePayment();
    Object.assign(event.data.object, { metadata: null, customer_details: null });
    expect((await deliver(event)).statusCode).toBe(200);
    const text = receiptText();
    expect(text).toContain('£185');
    expect(text).toMatch(/(?:pi|cs)_test_invoice/);
    expect(text).not.toMatch(/\bundefined\b|\bnull\b/i);
    expectNoBookingEffects();
  });

  it('keeps a £30 Payment Link with booking-like metadata separate from an agreed deposit', async () => {
    const event = invoicePayment();
    Object.assign(event.data.object, { amount_total: 3000, metadata: WEBSITE_META });
    expect((await deliver(event)).statusCode).toBe(200);
    const text = receiptText();
    expect(text).toContain('£30');
    expect(text).not.toMatch(/deposit paid|new booking|booking confirmed/i);
    expectNoBookingEffects();
  });

  it('handles a standalone link carrying journey metadata strictly as a Payment Link', async () => {
    const event = invoicePayment();
    event.data.object.metadata = { journey: 'v1', booking_id: BOOKING_ID, payment_kind: 'deposit' };
    expect((await deliver(event)).statusCode).toBe(200);
    expect(receiptText()).toContain('£185');
    expectNoBookingEffects();
  });

  it('keeps Stripe test-mode events out of production alerts', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect((await deliver(invoicePayment())).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(0);
    expectNoBookingEffects();
  });

  it('avoids a second notification after Telegram delivery is uncertain', async () => {
    fetch.mockRejectedValueOnce(new Error('Connection lost before receiving Telegram response'));
    const event = invoicePayment();
    expect((await deliver(event)).statusCode).toBe(503);
    expect((await deliver(event)).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(1);
    expectNoBookingEffects();
  });

  it('recognises a zero-decimal charge in its original currency', async () => {
    const event = invoicePayment();
    Object.assign(event.data.object, { amount_total: 18500, currency: 'jpy' });
    expect((await deliver(event)).statusCode).toBe(200);
    expect(receiptText().replaceAll(',', '')).toMatch(/(?:JPY|[¥￥])\s*18500|18500\s*JPY/i);
    expectNoBookingEffects();
  });

  it('sends once for a paid session across retries and a separate async success event', async () => {
    const event = invoicePayment();
    expect((await deliver(event)).statusCode).toBe(200);
    expect((await deliver(event)).statusCode).toBe(200);
    expect((await deliver({ ...event, id: 'evt_async_invoice', type: 'checkout.session.async_payment_succeeded' })).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(1);
    expectNoBookingEffects();
  });

  it('waits for verified success on a delayed payment', async () => {
    const event = invoicePayment();
    event.data.object.payment_status = 'unpaid';
    expect((await deliver(event)).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(0);

    event.data.object.payment_status = 'paid';
    expect((await deliver({ ...event, id: 'evt_later', type: 'checkout.session.async_payment_succeeded' })).statusCode).toBe(200);
    expect(receiptText()).toContain('£185');
    expectNoBookingEffects();
  });

  it('records each separate payment made on the same reusable link', async () => {
    const first = invoicePayment();
    const second = invoicePayment();
    second.id = 'evt_second_payment';
    second.data.object.id = 'cs_test_second_invoice';
    second.data.object.payment_intent = 'pi_test_second_invoice';
    expect((await deliver(first)).statusCode).toBe(200);
    expect((await deliver(second)).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(2);
    expectNoBookingEffects();
  });

  it.each([
    ['link creation', 'payment_link.created', { id: 'plink_test_invoice', object: 'payment_link' }],
    ['async failure', 'checkout.session.async_payment_failed', { payment_status: 'unpaid' }],
    ['expired checkout', 'checkout.session.expired', { payment_status: 'unpaid' }],
    ['unpaid checkout', 'checkout.session.completed', { payment_status: 'unpaid' }],
    ['subscription', 'checkout.session.completed', { mode: 'subscription' }],
    ['zero amount', 'checkout.session.completed', { amount_total: 0 }],
    ['missing amount', 'checkout.session.completed', { amount_total: null }],
    ['negative amount', 'checkout.session.completed', { amount_total: -85 }],
    ['fractional minor units', 'checkout.session.completed', { amount_total: 1.5 }],
    ['a checkout without a link or booking', 'checkout.session.completed', { payment_link: null, metadata: null }],
    ['unrelated checkout metadata', 'checkout.session.completed', { payment_link: null, metadata: { invoice_number: 'INV-0042' } }],
  ])('keeps %s silent', async (_label, type, overrides) => {
    const event = invoicePayment();
    event.type = type;
    Object.assign(event.data.object, overrides);
    expect((await deliver(event)).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(0);
    expectNoBookingEffects();
  });

  it('requests a retry when Telegram explicitly rejects the send, and delivers once on recovery', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 429, text: async () => '', json: async () => ({ ok: false, error_code: 429 }) });
    const event = invoicePayment();
    expect((await deliver(event)).statusCode).toBe(503);
    expect((await deliver(event)).statusCode).toBe(200);
    expect((await deliver(event)).statusCode).toBe(200);
    expect(telegramAlerts()).toHaveLength(2); // one rejection, one accepted receipt
    expectNoBookingEffects();
  });

  it('requests a retry without delivering when the database cannot claim a receipt', async () => {
    const table = db.from.bind(db);
    db.from = (name) => {
      if (name === 'processed_stripe_events') return { insert: async () => ({ error: { code: 'unavailable' } }) };
      return table(name);
    };
    expect((await deliver(invoicePayment())).statusCode).toBe(503);
    expect(telegramAlerts()).toHaveLength(0);
    expectNoBookingEffects();
  });
});

describe('stripe-webhook — genuine website deposits are preserved', () => {
  it.each([
    ['unpaid', { payment_status: 'unpaid' }],
    ['no payment required', { payment_status: 'no_payment_required' }],
    ['missing payment status', { payment_status: undefined }],
    ['one penny', { amount_total: 1 }],
    ['wrong amount', { amount_total: 18574 }],
    ['missing amount', { amount_total: undefined }],
    ['wrong currency', { currency: 'usd' }],
    ['non-payment session', { mode: 'subscription' }],
    ['missing session ID', { id: '' }],
    ['booking reference alone', { metadata: { booking_ref: 'LOCAL-ONLY' } }],
    ['unrelated service', { metadata: { service: 'Cleaning', email: 'offline@example.invalid' } }],
    ['invoice number', { metadata: { ...WEBSITE_META, invoice_number: 'INV-TEST-1' } }],
    ['invoice object', { invoice: 'in_test' }],
    ['unrecognised journey', { metadata: { ...WEBSITE_META, journey: 'v2' } }],
  ])('ignores an ineligible historical checkout (%s) before any side effects', async (_, overrides) => {
    const event = websiteDeposit();
    Object.assign(event.data.object, overrides);
    expect((await deliver(event)).statusCode).toBe(200);
    expect(db.tables.bookings).toHaveLength(0);
    expect(db.tables.customers).toHaveLength(0);
    expect(db.tables.processed_stripe_events).toHaveLength(0);
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ignores a test checkout in production before claiming the event', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect((await deliver(websiteDeposit())).statusCode).toBe(200);
    expect(db.tables.processed_stripe_events).toHaveLength(0);
    expect(db.tables.bookings).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never creates a paid booking from a live archived form, even with the old metadata and £30', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const event = { ...websiteDeposit({}, 'cs_live_retired'), livemode: true };
    for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
      expect((await deliver({ ...event, type })).statusCode).toBe(200);
    }
    expect(db.tables.bookings).toHaveLength(0);
    expect(db.tables.customers).toHaveLength(0);
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('supports the archived form in local test fixtures', async () => {
    const res = await deliver(websiteDeposit());

    expect(res.statusCode).toBe(200);
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0]).toMatchObject({ booking_ref: 'E81AA100127', stripe_session_id: 'cs_test_website',
      payment_status: 'paid', deposit_amount: 30, total_price: 339, full_name: 'Jane Smith', service: 'End of tenancy' });
    expect(sendMailMock.mock.calls.map(([mail]) => mail.to).sort()).toEqual(['business@example.invalid', 'jane@example.invalid']);
    expect(telegramAlerts()).toHaveLength(1);
    expect(db.tables.processed_stripe_events[0]).toMatchObject({ event_id: 'evt_cs_test_website', status: 'completed' });
  });

  it('falls back to the Stripe session ID when the website checkout sent an empty booking reference', async () => {
    const res = await deliver(websiteDeposit({ booking_ref: '' }, 'cs_test_no_reference'));

    expect(res.statusCode).toBe(200);
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0]).toMatchObject({ booking_ref: 'cs_test_no_reference', stripe_session_id: 'cs_test_no_reference',
      payment_status: 'paid', deposit_amount: 30, full_name: 'Jane Smith' });
    expect(telegramAlerts()).toHaveLength(1);
  });

  it('still recognises an older website checkout that has booking details but no confirmation token', async () => {
    const res = await deliver(websiteDeposit({ booking_ref: '', confirmation_token: '' }, 'cs_test_older'));

    expect(res.statusCode).toBe(200);
    expect(db.tables.bookings[0]).toMatchObject({ booking_ref: 'cs_test_older', full_name: 'Jane Smith' });
  });

  it('does not save or announce the same deposit twice on a repeat delivery', async () => {
    await deliver(websiteDeposit());
    const emailsAfterFirst = sendMailMock.mock.calls.length;
    const repeat = await deliver(websiteDeposit());

    expect(repeat.statusCode).toBe(200);
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.processed_stripe_events).toHaveLength(1);
    expect(sendMailMock.mock.calls.length).toBe(emailsAfterFirst);
    expect(telegramAlerts()).toHaveLength(1);
  });
});

describe('stripe-webhook — a CRM booking deposit is recorded once and confirms the booking', () => {
  const snapshot = { service: 'End of tenancy', items: '1 bedroom Complete', scope: 'Agreed checklist and oven',
    exclusions: 'Carpet extraction not selected', address: 'Test address', postcode: 'E1 1AA', date: '2027-10-10',
    time: '09:00–11:00', totalPence: 27900, preparation: 'Provide access',
    paymentPlan: 'deposit_after_agreement', paymentWindowHours: 48 };

  const crmDeposit = () => checkoutCompleted('evt_crm_deposit', {
    id: 'cs_test_crm_deposit', object: 'checkout.session', mode: 'payment', payment_link: null,
    payment_intent: 'pi_test_crm_deposit', payment_status: 'paid', status: 'complete', amount_total: 3000, currency: 'gbp',
    metadata: { journey: 'v1', booking_id: BOOKING_ID, checkout_attempt: 'attempt-1', offer_version: '1', payment_kind: 'deposit', amount_pence: '3000' },
  });

  beforeEach(() => {
    db = memoryDb({
      bookings: [{ id: BOOKING_ID, booking_ref: 'TEST-001', full_name: 'Test Customer', email: 'customer@example.invalid',
        phone: '07700900001', service: 'End of tenancy', address: 'Test address', postcode: 'E1 1AA',
        total_price: 279, deposit_amount: 0, payment_status: 'pending_payment', status: 'new' }],
      booking_journeys: [{ booking_id: BOOKING_ID, revision: 3, offer_version: 1, state: 'offered', draft: snapshot, snapshot,
        previous_snapshot: null, token_generation: '33333333-3333-4333-8333-333333333333', token_expires_at: '2099-01-01T00:00:00Z',
        hold_until: '2099-01-01T00:00:00Z', checkout_id: 'cs_test_crm_deposit', checkout_kind: 'deposit',
        checkout_creating_at: null, paid_pence: 0, refunded_pence: 0, customer_request: null }],
    });
  });

  it('leaves an offered CRM booking alone when a test event reaches production', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect((await deliver(crmDeposit())).statusCode).toBe(200);
    expect(db.tables.booking_journeys[0].state).toBe('offered');
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    expect(db.tables.booking_journey_messages).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('confirms an agreed £30 live-shaped checkout once, including after delayed settlement', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const event = { ...crmDeposit(), livemode: true };
    event.data.object.id = 'cs_live_agreed';
    db.tables.booking_journeys[0].checkout_id = event.data.object.id;
    event.data.object.payment_status = 'unpaid';
    expect((await deliver(event)).statusCode).toBe(200);
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    event.data.object.payment_status = 'paid';
    for (let i = 0; i < 2; i++) {
      expect((await deliver({ ...event, type: 'checkout.session.async_payment_succeeded' })).statusCode).toBe(200);
    }
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0]).toMatchObject({ id: BOOKING_ID, status: 'confirmed', deposit_amount: 30 });
    expect(db.tables.booking_journey_payments).toHaveLength(1);
  });

  it.each(['invoice', 'invoice_number', 'payment_link'])('cannot turn a £30 %s into a booking deposit via copied metadata', async field => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const event = { ...crmDeposit(), livemode: true };
    event.data.object.id = 'cs_live_invoice';
    db.tables.booking_journeys[0].checkout_id = event.data.object.id;
    if (field === 'invoice_number') event.data.object.metadata.invoice_number = 'INV-TEST';
    else event.data.object[field] = 'other_document';
    for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
      expect((await deliver({ ...event, type, id: 'evt_' + type })).statusCode).toBe(200);
    }
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.booking_measurement_outbox || []).toHaveLength(0);
    expect(db.tables.booking_journeys[0].state).toBe('offered');
    expect(db.tables.booking_journey_payments).toHaveLength(0);
    expect(db.tables.booking_journey_messages).toHaveLength(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(telegramAlerts()).toHaveLength(field === 'payment_link' ? 1 : 0);
  });

  it('records the £30 deposit, confirms the existing booking and creates no second booking', async () => {
    const res = await deliver(crmDeposit());

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ received: true });
    expect(db.tables.booking_journey_payments).toHaveLength(1);
    expect(db.tables.booking_journey_payments[0]).toMatchObject({ external_id: 'cs_test_crm_deposit', kind: 'deposit', amount_pence: 3000 });
    expect(db.tables.booking_journeys[0]).toMatchObject({ state: 'confirmed', paid_pence: 3000, checkout_id: null, hold_until: null });
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0]).toMatchObject({ id: BOOKING_ID, booking_ref: 'TEST-001', status: 'confirmed',
      payment_status: 'paid', deposit_amount: 30, balance_status: 'not_due' });
    expect(db.tables.booking_journey_messages.map((message) => message.kind)).toContain('confirmation');
    // The legacy website-deposit path, and its "New booking" alert, is never reached.
    expect(db.tables.processed_stripe_events).toHaveLength(0);
    expect(sendMailMock.mock.calls.every(([mail]) => !/^New booking/.test(mail.subject || ''))).toBe(true);
  });

  it('does not credit the deposit twice when Stripe delivers it again', async () => {
    await deliver(crmDeposit());
    const repeat = await deliver(crmDeposit());

    expect(repeat.statusCode).toBe(200);
    expect(db.tables.booking_journey_payments).toHaveLength(1);
    expect(db.tables.booking_journeys[0]).toMatchObject({ state: 'confirmed', paid_pence: 3000 });
    expect(db.tables.bookings).toHaveLength(1);
  });
});

describe('isWebsiteDepositCheckout', () => {
  it.each([
    [websiteDeposit().data.object, true],
    [websiteDeposit({ booking_ref: '', deposit: '' }).data.object, true],
    [websiteDeposit({ booking_ref: '', confirmation_token: '' }).data.object, true],
    [{ ...websiteDeposit().data.object, payment_link: 'plink_1' }, false],
    [{ metadata: {} }, false],
    [{ metadata: { service: 'Carpet cleaning' } }, false],
    [{}, false],
    [null, false],
  ])('%j → %s', (session, expected) => {
    expect(isWebsiteDepositCheckout(session)).toBe(expected);
  });
});
