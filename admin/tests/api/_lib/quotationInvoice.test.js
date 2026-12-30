import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quotationInvoice } from '../../../api/_lib/quotationInvoice.js';
import { getCustomerDetail } from '../../../api/_lib/customerLifecycle.js';
import { issueInvoice, recordPayment, updateDraftInvoice } from '../../../api/_lib/invoiceLifecycle.js';
import { createReceiptIfPaid } from '../../../api/_lib/receiptLifecycle.js';
import { createFakeSupabase } from './fakeSupabase.js';

const id = '10000000-0000-4000-8000-000000000001';
const bookingId = '20000000-0000-4000-8000-000000000002';
const staff = '30000000-0000-4000-8000-000000000003';
const invoiceId = '40000000-0000-4000-8000-000000000004';
const owner = '50000000-0000-4000-8000-000000000005';
const payer = '60000000-0000-4000-8000-000000000006';
const unrelated = '70000000-0000-4000-8000-000000000007';
const row = {
  id, revision: 4, serial_number: 1, status: 'accepted', accepted_option: 1,
  booking_id: bookingId, booking_ref: 'TEST-ONLY',
  document: { options: [{ items: [] }, { items: [{ description: 'Test service', quantity: 2, unitPence: 12525 }] }] },
};
const input = {
  quotationRevision: 4, acceptedOption: 1, bookingId, bookingRefSnapshot: 'untrusted',
  customer: { name: 'TEST PREVIEW', email: 'test@example.invalid' },
  depositApplied: 32.50, items: [{ description: 'Test service', quantity: 2, unitPrice: 125.25 }],
};
function setup(record = row) {
  return {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: record }),
    rpc: vi.fn().mockResolvedValue({ data: { invoiceId } }),
  };
}

describe('accepted quotation to invoice draft', () => {
  beforeEach(() => vi.stubEnv('CRM_QUOTATION_INVOICES_ENABLED', 'true'));
  afterEach(() => vi.unstubAllEnvs());

  it('preserves the accepted line discount once and refuses to lose it on save', async () => {
    const record = structuredClone(row);
    record.document.options[1].items[0].discountPence = 1005;
    const db = setup(record);
    await expect(quotationInvoice(db, id, staff, input)).rejects.toMatchObject({ status: 409 });
    expect(db.rpc).not.toHaveBeenCalled();
    await quotationInvoice(db, id, staff, { ...input, items: [{ ...input.items[0], lineDiscount: 10.05 }] });
    expect(db.rpc).toHaveBeenCalledWith('quotation_invoice_draft', expect.objectContaining({
      p_items: [expect.objectContaining({ line_discount: 10.05, line_total: 240.45 })],
      p_invoice: expect.objectContaining({ total: 240.45, amount_due: 207.95, tax_total: 0, document_status: 'draft' }),
    }));
  });

  it('defaults off before even reading the database', async () => {
    vi.stubEnv('CRM_QUOTATION_INVOICES_ENABLED', undefined);
    const db = setup();
    await expect(quotationInvoice(db, id, staff, input)).rejects.toMatchObject({ status: 503 });
    expect(db.from).not.toHaveBeenCalled();
  });
  it('only asks for verified deposit information on a read', async () => {
    const db = setup();
    db.rpc.mockResolvedValue({ data: { depositPence: 3250 } });
    await expect(quotationInvoice(db, id, staff)).resolves.toMatchObject({ depositPence: 3250 });
    expect(db.rpc).toHaveBeenCalledWith('quotation_invoice_draft', expect.objectContaining({ p_invoice: null, p_items: null }));
  });
  it('only returns saved booking choices, without exposing other profile data', async () => {
    const db = setup();
    db.rpc.mockResolvedValue({ data: { depositPence: 0, bookingCustomers: [
      { id: owner, name: 'Test service', role: 'owner', email: 'private@example.invalid' },
      { id: payer, name: 'Test payer', role: 'payer' },
    ] } });
    const reviewed = await quotationInvoice(db, id, staff);
    expect(reviewed.bookingCustomers).toEqual([
      { id: owner, name: 'Test service', role: 'owner' }, { id: payer, name: 'Test payer', role: 'payer' },
    ]);
    db.rpc.mockResolvedValue({ data: { depositPence: 0, bookingCustomers: [{ id: payer, name: 'Test payer', role: 'payer' }] } });
    await expect(quotationInvoice(db, id, staff)).rejects.toMatchObject({ status: 503 });
  });
  it.each([
    { billingCustomerId: unrelated }, { reviewedOwnerId: owner }, { reviewedOwnerId: owner, billingCustomerId: payer },
    { reviewedOwnerId: 'invalid', billingCustomerId: payer, serviceCustomerId: null },
  ])('requires a valid owner review and both decisions for linked records %j', async patch => {
    const db = setup();
    await expect(quotationInvoice(db, id, staff, { ...input, ...patch })).rejects.toMatchObject({ status: 409 });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each([owner, payer])('keeps one invoice and receipt in each chosen history through issue, payment and retry (%s)', async billingCustomerId => {
    const db = setup();
    const approved = { ...input, depositApplied: 0, reviewedOwnerId: owner, serviceCustomerId: owner, billingCustomerId };
    await quotationInvoice(db, id, staff, approved);
    const { p_invoice, p_items } = db.rpc.mock.calls[0][1];
    expect(p_invoice).toMatchObject({ reviewed_owner_id: owner, service_customer_id: owner, billing_customer_id: billingCustomerId, amount_due: 250.5 });
    // The separate PostgreSQL test checks the atomic insert. Continue with
    // its approved fields through the real lifecycle and customer queries.
    const ledger = createFakeSupabase({
      customers: [owner, payer, unrelated].map(id => ({ id, email: input.customer.email, phone: '00000000000' })),
      invoices: [{ id: invoiceId, ...p_invoice, updated_at: '2026-01-01T00:00:00.000Z' }],
      invoice_items: p_items.map(item => ({ ...item, invoice_id: invoiceId })),
    });
    const history = id => getCustomerDetail(ledger, id);
    expect(await history(owner)).toMatchObject({ invoices: [{ id: invoiceId }], receipts: [], outstandingBalance: 0, totalPaid: 0 });
    expect(await updateDraftInvoice(ledger, invoiceId, approved, staff)).toMatchObject({ ok: true });
    expect(await issueInvoice(ledger, invoiceId, staff)).toMatchObject({ ok: true });
    for (const customerId of new Set([owner, billingCustomerId])) {
      expect(await history(customerId)).toMatchObject({ invoices: [{ id: invoiceId }], receipts: [], outstandingBalance: 250.5, totalPaid: 0 });
    }
    const payment = { amount: 250.5, method: 'cash', paymentDate: '2026-01-01', operationId: '80000000-0000-4000-8000-000000000008' };
    const paid = await recordPayment(ledger, invoiceId, payment, staff, { createReceiptIfPaid });
    expect(paid).toMatchObject({ ok: true, amountDue: 0, receiptId: expect.any(String) });
    expect(await recordPayment(ledger, invoiceId, payment, staff, { createReceiptIfPaid })).toMatchObject({ replayed: true, receiptId: paid.receiptId });
    for (const customerId of [owner, payer, unrelated]) {
      const linked = customerId === owner || customerId === billingCustomerId;
      expect(await history(customerId)).toMatchObject({
        invoices: linked ? [{ id: invoiceId, paymentStatus: 'paid' }] : [],
        receipts: linked ? [{ id: paid.receiptId, totalPaid: 250.5 }] : [],
        outstandingBalance: 0, totalPaid: linked ? 250.5 : 0,
      });
    }
  });
  it('uses the authoritative booking, recalculates, and reopens the same draft on retry', async () => {
    const db = setup();
    const result = await quotationInvoice(db, id, staff, { ...input, status: 'issued', amountDue: 1 });
    expect(result).toEqual({ id: invoiceId });
    expect(db.rpc).toHaveBeenCalledWith('quotation_invoice_draft', {
      p_id: id, p_revision: 4, p_option: 1, p_actor: staff,
      p_invoice: expect.objectContaining({
        booking_id: bookingId, booking_ref_snapshot: 'TEST-ONLY', total: 250.5, deposit_applied: 32.5,
        amount_due: 218, document_status: 'draft', payment_status: 'unpaid', amount_paid: 0,
      }),
      p_items: [expect.objectContaining({ description: 'Test service', unit_price: 125.25, line_total: 250.5 })],
    });
    await expect(quotationInvoice(db, id, staff)).resolves.toMatchObject({ invoiceId });
  });
  it.each([
    { quotationRevision: 3 }, { acceptedOption: 0 }, { bookingId: null }, { documentDiscount: 1 },
    { items: [{ ...input.items[0], unitPrice: 125.24 }] }, { items: [{ ...input.items[0], quantity: 1 }] },
    { items: [{ ...input.items[0], description: 'Different work' }] }, { items: [{ ...input.items[0], lineDiscount: 1 }] },
  ])('refuses altered or stale input %j', async patch => {
    const db = setup();
    await expect(quotationInvoice(db, id, staff, { ...input, ...patch })).rejects.toMatchObject({ status: 409 });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it('rejects a superseded quotation', async () => {
    const db = setup({ ...row, status: 'superseded' });
    await expect(quotationInvoice(db, id, staff, input)).rejects.toMatchObject({ status: 409 });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each([
    [{ error: { message: 'quotation_booking_review', code: '40001' } }, 409],
    [{ error: { message: 'quotation_customer_review', code: '40001' } }, 409],
    [{ error: { code: '40001' } }, 409],
    [{ error: { code: '42883' } }, 503],
    [{ data: {} }, 503],
  ])('never falls back to a regular invoice when the guarded write fails', async (response, status) => {
    const db = setup();
    db.rpc.mockResolvedValue(response);
    await expect(quotationInvoice(db, id, staff, input)).rejects.toMatchObject({ status });
    expect(db.from).toHaveBeenCalledTimes(1);
    expect(db.from).toHaveBeenCalledWith('crm_quotations');
  });
});
