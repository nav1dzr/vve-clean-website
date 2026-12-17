import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './fakeSupabase.js';
import { getBusinessSettings } from '../../../api/_lib/businessSettings.js';
import {
  processInvoiceEmail, processDueInvoiceEmails, queueInvoiceEmail, rescheduleInvoiceEmail, sendInvoiceEmailNow,
} from '../../../api/_lib/invoiceEmailOutbox.js';

const invoiceId = '11111111-1111-4111-8111-111111111111';
const emailId = '22222222-2222-4222-8222-222222222222';
const date = '2026-12-17';
const at = (time) => new Date(`${date}T${time}:00Z`);

async function setup() {
  const db = createFakeSupabase({
    invoices: [{
      id: invoiceId, invoice_number: 'TEST', document_status: 'issued', payment_status: 'unpaid',
      total: 1, amount_due: 1, document_version: 1, customer_email: 'test@example.invalid',
      payment_option: 'bank_transfer', business_snapshot: getBusinessSettings(), pdf_storage_path: 'test.pdf',
    }],
  });
  await db.storage.from('financial-documents').upload('test.pdf', Buffer.from('%PDF-synthetic'));
  const { row } = await queueInvoiceEmail(db, invoiceId, { id: emailId, date, time: '08:00' }, 'admin', { now: at('07:00') });
  const deps = { isConfigured: () => true, send: vi.fn(async () => ({ ok: true })) };
  return { db, row, deps };
}

describe('scheduled invoice claim', () => {
  it('honours a new time saved between the due scan and the claim, then sends once at that time', async () => {
    const { db, row, deps } = await setup();
    const scan = { ...row };
    const moved = await rescheduleInvoiceEmail(db, invoiceId, emailId, { date, time: '08:30' }, { now: at('08:00') });
    expect(moved.ok).toBe(true);

    expect(await processInvoiceEmail(db, scan, { now: at('08:01'), deps })).toMatchObject({ outcome: 'skipped' });
    expect(row).toMatchObject({ status: 'scheduled', attempts: 0, scheduled_for: at('08:30').toISOString() });
    expect(deps.send).not.toHaveBeenCalled();

    expect(await processDueInvoiceEmails(db, { now: at('08:30'), deps })).toMatchObject({ sent: 1 });
    expect(await processDueInvoiceEmails(db, { now: at('08:31'), deps })).toMatchObject({ processed: 0 });
    expect(deps.send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a future send', { scheduled_for: at('08:30').toISOString() }],
    ['a future retry', { attempts: 1, next_attempt_at: at('08:05').toISOString() }],
    ['a held email', { status: 'held' }],
  ])('never claims %s automatically, even when called directly', async (_case, patch) => {
    const { db, row, deps } = await setup();
    Object.assign(row, patch);
    const scan = { ...row };
    expect(await processInvoiceEmail(db, scan, { now: at('08:01'), deps })).toMatchObject({ outcome: 'skipped' });
    expect(row).toEqual(scan);
    expect(deps.send).not.toHaveBeenCalled();
  });

  it('still allows explicit Send now before the scheduled time', async () => {
    const { db, deps } = await setup();
    const result = await sendInvoiceEmailNow(db, invoiceId, emailId, 'admin', { now: at('07:30'), deps });
    expect(result.outcome).toBe('sent');
    expect(deps.send).toHaveBeenCalledTimes(1);
  });
});
