import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quotationInvoice } from '../../../api/_lib/quotationInvoice.js';

const id = '10000000-0000-4000-8000-000000000001';
const bookingId = '20000000-0000-4000-8000-000000000002';
const staff = '30000000-0000-4000-8000-000000000003';
const invoiceId = '40000000-0000-4000-8000-000000000004';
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
