import { extractPdfText } from './pdfTextExtract.js';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { validateQuotationDocument, quotationDefaults, createQuotation, getQuotation, listQuotations, saveQuotation, quotationPdf, actOnQuotation } from '../../../api/_lib/quotations.js';
import { quotationsHandler } from '../../../api/_lib/quotationsRoute.js';
import { verifyAdminRequest } from '../../../api/_lib/adminAuth.js';
import { getServiceClient } from '../../../api/_lib/supabaseAdmin.js';

vi.mock('../../../api/_lib/adminAuth.js', () => ({ verifyAdminRequest: vi.fn() }));
vi.mock('../../../api/_lib/supabaseAdmin.js', () => ({ getServiceClient: vi.fn() }));

const key = '10000000-0000-4000-8000-000000000001';
const source = '20000000-0000-4000-8000-000000000002';
const staff = '30000000-0000-4000-8000-000000000003';
const now = new Date('2026-12-01T10:00:00Z');
const pdf = Buffer.from('%PDF-official preserved');
const document = () => ({ customerName: 'Example charity', customerEmail: 'office@example.invalid', service: 'Office carpet cleaning',
  address: 'Test office', scope: 'Clean carpets on the first floor.', validUntil: '2026-12-31',
  options: [{ name: 'Whole floor', items: [{ description: 'Carpet cleaning', quantity: 1.25, unitPence: 14801 }] },
    { name: 'Entrance', items: [{ description: 'Entrance only', quantity: 1, unitPence: 8500 }] }] });

// Models PostgREST's return-after-filter and compare-and-swap. Each single()
// applies all filters atomically, so competing requests can only claim one send.
function database(seed = {}) {
  const tables = { crm_quotations: [], bookings: [], booking_journeys: [], contact_enquiries: [], ...seed };
  const writes = [];
  return { tables, writes, from(table) {
    const rows = tables[table];
    if (!rows) throw Error('Unexpected table ' + table);
    let patch, addition;
    const filters = [];
    function result() {
      if (addition) {
        if (rows.some(row => row.id === addition.id)) return { data: null, error: { code: '23505' } };
        const row = { serial_number: rows.length + 1, status: 'draft', revision: 1, ...addition };
        rows.push(row);
        writes.push(table);
        return { data: structuredClone(row), error: null };
      }
      const row = rows.find(item => filters.every(([col, val]) => item[col] === val));
      if (row && patch) {
        Object.assign(row, patch);
        writes.push(table);
      }
      return { data: row ? structuredClone(row) : null, error: null };
    }
    return { select() { return this; }, eq(col, val) { filters.push([col, val]); return this; },
      insert(data) { addition = data; return this; }, update(data) { patch = data; return this; },
      order() { return this; }, range(start, end) {
        return { data: rows.filter(row => filters.every(([col, val]) => row[col] === val)).slice(start, end + 1), error: null };
      }, maybeSingle: result, single: result };
  } };
}

async function issue(db) {
  const draft = await createQuotation(db, staff, { operationId: key, document: document() });
  return actOnQuotation(db, key, staff, { action: 'issue', revision: draft.revision }, { now, render: async () => pdf });
}

const sendInput = { revision: 2, action: 'send', confirmedRecipient: 'office@example.invalid' };
const sender = send => ({ now, isConfigured: () => true, send });
async function call(method, query, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url: '/api/search?resource=quotations' + query, headers: {} });
  const res = { writeHead: vi.fn(), end: vi.fn() };
  await quotationsHandler(req, res);
  const [status, headers] = res.writeHead.mock.calls[0];
  return { status, headers, body: res.end.mock.calls[0][0] };
}

describe('quotation requests, money and issuing', () => {
  it('validates invoice details independently of the quotation recipient and the full-line discount', () => {
    const input = { ...document(), billingName: '  Example accounts ', billingEmail: 'billing@example.invalid' };
    const item = input.options[0].items[0];
    item.discountPence = 120;
    expect(validateQuotationDocument(input, { issue: true, now })).toMatchObject({
      billingName: 'Example accounts', billingEmail: 'billing@example.invalid',
      customerEmail: 'office@example.invalid', paymentTerms: '',
    });
    expect(() => validateQuotationDocument({ ...input, billingEmail: 'wrong' })).toThrow(/invoice email/);
    for (const bad of [1.1, -1, 25000, '120']) {
      item.discountPence = bad;
      expect(() => validateQuotationDocument(input)).toThrow();
    }
  });

  it('stops half-penny rounding disagreements before an unconvertible quote is issued', () => {
    const input = document();
    Object.assign(input.options[0].items[0], { quantity: 1.15, unitPence: 50 });
    expect(() => validateQuotationDocument(input, { issue: true, now })).toThrow(/rounds differently/);
  });

  it('declines to render a different revision when another staff member has saved changes', async () => {
    const db = database({ crm_quotations: [{ id: key, status: 'draft', revision: 2, document: document() }] });
    const render = vi.fn();
    await expect(quotationPdf(db, key, render, '1')).rejects.toMatchObject({ status: 409 });
    expect(render).not.toHaveBeenCalled();
  });

  it('retains both directions of a revised quotation without touching the earlier record', async () => {
    const db = database({ crm_quotations: [
      { id: key, status: 'superseded', serial_number: 1, document: document() },
      { id: source, status: 'draft', serial_number: 2, revised_from_id: key, document: document() },
    ] });
    expect((await getQuotation(db, key)).revisedToId).toBe(source);
    expect((await getQuotation(db, source)).revisedFromId).toBe(key);
    expect(db.writes).toEqual([]);
  });

  it('takes scope, exact agreed total and address from the saved agreement', async () => {
    const db = database({ bookings: [{ id: source, booking_ref: 'TEST-ONLY', full_name: 'Example', email: 'office@example.invalid',
      address: 'Original', postcode: 'E8 1AA', service: 'Original items', total_price: 45, quote_config: {} }],
      booking_journeys: [{ booking_id: source, snapshot: { items: '3 × chairs\n2 × sofas', scope: 'Spot-clean arms',
        service: 'Upholstery', address: 'Updated, E8 1AA', postcode: 'E8 1AA', exclusions: 'Leather', totalPence: 35050 } }] });
    const data = await quotationDefaults(db, { bookingId: source });
    expect(data.bookingRef).toBe('TEST-ONLY');
    expect(data.document).toMatchObject({ service: 'Upholstery', address: 'Updated, E8 1AA', exclusions: 'Leather' });
    expect(data.document.scope).toBe('3 × chairs\n2 × sofas\nSpot-clean arms');
    expect(data.document.options[0].items[0].unitPence).toBe(35050);
    expect(db.writes).toEqual([]);
  });

  it('preserves original legacy items and never turns an unpriced enquiry into a fixed price', async () => {
    const db = database({ bookings: [{ id: source, service: 'Move out\nGarage only', full_name: 'Example', total_price: '1792.65',
      quote_config: { service: 'deep', deepService: 'end_of_tenancy' } }],
      contact_enquiries: [{ id: source, full_name: 'Example', email: 'office@example.invalid', service: 'Commercial',
        message: 'Please quote for the stairwell.', internal_notes: 'Private notes' }] });
    const booking = (await quotationDefaults(db, { bookingId: source })).document;
    expect(booking.scope).toBe('Move out\nGarage only');
    expect(booking.options[0].items[0].unitPence).toBe(179265);
    const enquiry = (await quotationDefaults(db, { requestId: source })).document;
    expect(enquiry.scope).toBe('Please quote for the stairwell.');
    expect(enquiry.options[0].items[0].unitPence).toBeNull();
    expect(JSON.stringify(enquiry)).not.toContain('Private notes');
    await expect(quotationDefaults(db, { bookingId: source, requestId: source })).rejects.toMatchObject({ status: 400 });
    await expect(quotationDefaults(db, { requestId: staff })).rejects.toMatchObject({ status: 404 });
  });

  it('retains the full combined scope and postcode from long saved agreements', async () => {
    const db = database({ bookings: [{ id: source, service: 'Commercial', full_name: 'Example' }],
      booking_journeys: [{ booking_id: source, snapshot: { items: 'A'.repeat(3000), scope: 'B'.repeat(3000),
        address: 'C'.repeat(500), postcode: 'E8 1AA', totalPence: 44500 } }] });
    const draft = await createQuotation(db, staff, { bookingId: source, operationId: key });
    expect(draft.document.scope.length).toBe(6001);
    expect(draft.document.address.endsWith('E8 1AA')).toBe(true);
  });

  it('allows a draft to be unpriced; issuing validates names, expiry, price, quantity and invoice ceilings', () => {
    const item = d => d.options[0].items[0];
    const input = document();
    item(input).unitPence = null;
    expect(validateQuotationDocument(input).options[0].items[0].unitPence).toBeNull();
    expect(() => validateQuotationDocument(input, { issue: true, now })).toThrow(/price/);
    for (const mutate of [
      d => { d.validUntil = '2026-02-31'; }, d => { d.validUntil = '2026-11-01'; },
      d => { d.customerName = ''; }, d => { d.customerEmail = 'a@example.invalid,b@example.invalid'; },
      d => { d.options[1].name = d.options[0].name; }, d => { item(d).unitPence = 1.9; },
      d => { item(d).quantity = 1.001; }, d => { item(d).quantity = 1001; }, d => { item(d).unitPence = 10000001; },
      d => { d.options[0].items = Array.from({ length: 6 }, () => ({ description: 'Floor', quantity: 1, unitPence: 10000000 })); },
    ]) {
      const draft = document();
      mutate(draft);
      expect(() => validateQuotationDocument(draft, { issue: true, now })).toThrow();
    }
    expect(validateQuotationDocument(document(), { issue: true, now }).options[0].items[0].quantity).toBe(1.25);
  });

  it('retries a create once, detects a reused operation with new details, and rejects stale edits', async () => {
    const db = database();
    const input = { operationId: key, document: document() };
    const [a, b] = await Promise.all([createQuotation(db, staff, input), createQuotation(db, staff, input)]);
    expect(a.id).toBe(b.id);
    expect(a.reference).toBe('Q-000001');
    expect(db.tables.crm_quotations).toHaveLength(1);
    await expect(createQuotation(db, staff, { ...input, document: { ...document(), service: 'Different' } })).rejects.toMatchObject({ status: 409 });
    const saved = await saveQuotation(db, key, staff, { revision: 1, document: { ...document(), scope: 'New scope' } });
    expect(saved.document.scope).toBe('New scope');
    await expect(saveQuotation(db, key, staff, { revision: 1, document: document() })).rejects.toMatchObject({ status: 409 });
    const list = await listQuotations(db, new URLSearchParams({ requestId: source }));
    expect(list.quotations).toEqual([]);
  });
});

describe('issued quotation delivery and acceptance', () => {
  it('keeps the issued PDF identical for download and email; competing and repeated sends reach the transport once', async () => {
    const db = database();
    await createQuotation(db, staff, { operationId: key, document: document() });
    await actOnQuotation(db, key, staff, { action: 'issue', revision: 1 }, { now });
    const render = vi.fn(() => { throw Error('Issued PDF must stay frozen'); });
    const { bytes: official } = await quotationPdf(db, key, render);
    expect(official.subarray(0, 5).toString()).toBe('%PDF-');
    const content = extractPdfText(official);
    for (const expected of ['Q-000001', 'Example charity', 'Whole floor', '£185.01', 'Entrance', '£85.00']) expect(content).toContain(expected);
    await expect(saveQuotation(db, key, staff, { revision: 2, document: document() })).rejects.toMatchObject({ status: 409 });
    const send = vi.fn(async () => ({ ok: true }));
    await expect(actOnQuotation(db, key, staff, { ...sendInput, confirmedRecipient: 'somebody@example.invalid' }, sender(send))).rejects.toThrow(/recipient/);
    const attempts = await Promise.allSettled([1, 2].map(() => actOnQuotation(db, key, staff, sendInput, sender(send))));
    expect(attempts.some(item => item.status === 'fulfilled')).toBe(true);
    expect((await actOnQuotation(db, key, staff, sendInput, sender(send))).status).toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'office@example.invalid', attachments: [{ content: official, filename: 'Q-000001.pdf' }] });
    expect(render).not.toHaveBeenCalled();
    expect(new Set(db.writes)).toEqual(new Set(['crm_quotations']));
  });

  it('releases definite non-deliveries for explicit retry; uncertain deliveries cannot send again', async () => {
    const db = database();
    await issue(db);
    await expect(actOnQuotation(db, key, staff, sendInput, sender(async () => ({ ok: false, uncertain: false })))).rejects.toMatchObject({ status: 503 });
    const row = () => db.tables.crm_quotations[0];
    expect(row().status).toBe('issued');
    await expect(actOnQuotation(db, key, staff, { ...sendInput, revision: row().revision }, sender(async () => { throw Error('Timeout'); }))).rejects.toMatchObject({ status: 503 });
    expect(row().status).toBe('send_uncertain');
    const send = vi.fn();
    await expect(actOnQuotation(db, key, staff, { ...sendInput, revision: row().revision }, sender(send))).rejects.toMatchObject({ status: 409 });
    await expect(actOnQuotation(db, key, staff, { action: 'confirm_delivery', revision: row().revision }, { now })).rejects.toMatchObject({ status: 409 });
    expect((await actOnQuotation(db, key, staff, { action: 'confirm_delivery', revision: row().revision, confirmed: true }, { now })).status).toBe('sent');
    expect(send).not.toHaveBeenCalled();
  });

  it('records only the chosen option on a current quotation and never writes a booking, invoice or payment', async () => {
    const db = database();
    await issue(db);
    const accept = { action: 'record_acceptance', revision: 2, acceptedOption: 1 };
    await expect(actOnQuotation(db, key, staff, { ...accept, acceptedOption: -1 }, { now })).rejects.toThrow(/option/);
    await expect(actOnQuotation(db, key, staff, accept, { now: new Date('2027-01-01') })).rejects.toThrow(/expired/);
    const result = await actOnQuotation(db, key, staff, accept, { now });
    expect(result).toMatchObject({ status: 'accepted', acceptedOption: 1 });
    expect(new Set(db.writes)).toEqual(new Set(['crm_quotations']));
  });
});

describe('staff-only quotation route', () => {
  beforeEach(() => vi.clearAllMocks());
  it.each(['GET', 'POST', 'PATCH'])('authenticates %s before accessing a PDF or a record', async method => {
    verifyAdminRequest.mockResolvedValue({ ok: false, status: 403, error: 'Staff required' });
    expect((await call(method, '&id=' + key + '&format=pdf', {})).status).toBe(403);
    expect(getServiceClient).not.toHaveBeenCalled();
  });
  it('serves the exact issued file privately through the normal multiplexer path', async () => {
    const db = database();
    await issue(db);
    verifyAdminRequest.mockResolvedValue({ ok: true, admin: { id: staff } });
    getServiceClient.mockReturnValue(db);
    const response = await call('GET', '&id=' + key + '&format=pdf');
    expect(response.status).toBe(200);
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store', 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="Q-000001.pdf"' });
    expect(response.body).toEqual(pdf);
  });
});
