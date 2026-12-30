import { describe, it, expect, vi, afterEach } from 'vitest';
import { createFakeSupabase } from './fakeSupabase.js';
import { getCustomerDetail } from '../../../api/_lib/customerLifecycle.js';
import { customerActivity } from '../../../api/_lib/customerActivity.js';

const id = '00000000-0000-4000-8000-000000000001';
const b = id.slice(0,-1) + '2';
const e = id.slice(0,-1) + '3';
const customer = { id, email: 'test_one@example.invalid' };
const bookings = [{ id: b, enquiryId: e, match: 'saved' }];
afterEach(() => vi.unstubAllEnvs());

describe('customer history', () => {
  it('keeps manual ownership across contact edits, rejects shared details and shows the same appointment state as bookings', async () => {
    const db = createFakeSupabase({
      customers: [customer],
      bookings: [
        { id: b, first_source: 'admin_manual', owner: id, enquiry: e, 'quote_config->>manualCustomerId': id, status: 'new' },
        { id: 'another', first_source: 'admin_manual', owner: b, email: customer.email },
        { id: 'contact', email: customer.email },
        { id: 'forged', first_source: 'web', owner: id, 'quote_config->>manualCustomerId': id },
        { id: 'public', first_source: 'admin_manual', request_key: e, owner: id, 'quote_config->>manualCustomerId': id },
      ],
      booking_journeys: [{ booking_id: b, state: 'confirmed', snapshot: { paymentPlan: 'after_clean' } }],
    });
    const result = await getCustomerDetail(db, id);
    expect(result.bookings).toHaveLength(2);
    expect(result.bookings).toContainEqual(expect.objectContaining({ id: b, match: 'saved', enquiryId: e, journeyState: 'confirmed' }));
    expect(result.bookings).toContainEqual(expect.objectContaining({ id: 'contact', match: 'contact' }));
    expect(JSON.stringify(result.bookings)).not.toContain('quote_config');
  });

  it('rejects cross-customer records, labels inferred contacts and returns only safe summaries', async () => {
    vi.stubEnv('COMPLETION_REPORTS_ENABLED', 'true');
    vi.stubEnv('CRM_QUOTATION_INVOICES_ENABLED', 'true');
    const rows = {
      invoice_events: [{ id:'edit', event_type:'updated', metadata:'private' }],
      customer_emails: [{ id:'mail', status:'accepted', body:'private' }],
      cleaning_completion_reports: [{ id:'own', customer_id:id }, { id:'other', customer_id:b, booking_id:b }],
      contact_enquiries: [{ id:e }, { id:b, email:customer.email.toUpperCase() }, { id:'false', email:'testXone@example.invalid' }],
      crm_quotations: [{ id:'booking', booking_id:b, serial_number:41, document:'private', invoice_id:id }, { id:'query', request_id:e },
        { id:'manual', contact:customer.email, invoice_id:b }, { id:'wrong', booking_id:e, contact:customer.email }],
    };
    const db = createFakeSupabase();
    const from = db.from;
    db.from = name => {
      const q = from(name);
      q.limit = () => ({data:rows[name]});
      return q;
    };
    const result = await customerActivity(db, {customer, bookings});
    expect(result.unavailable).toEqual([]);
    expect(result.entries.map(r=>r.id)).toEqual(['edit','mail',e,b,'own','booking','query','manual']);
    expect(result.entries.find(r=>r.id==='booking')).toMatchObject({ reference:'Q-000041', possible:false });
    expect(result.entries.filter(r=>r.possible).map(r=>r.id)).toEqual([b, 'manual']);
    expect(result.entries.filter(r=>r.invoiceId).map(r=>r.invoiceId)).toEqual([id]);
    expect(JSON.stringify(result)).not.toMatch(/private|@/);
  });

  it('flags stale booking status when journey state cannot be loaded', async () => {
    const db = createFakeSupabase({ customers:[customer], bookings:[{ id:b, email:customer.email, status:'confirmed' }] });
    const from = db.from;
    db.from = name => name === 'booking_journeys'
      ? { select: () => ({ in: () => ({ error: new Error('offline') }) }) } : from(name);
    const result = await getCustomerDetail(db, id);
    expect(result.bookings[0].journeyUnavailable).toBe(true);
  });

  it('indicates incomplete history without suppressing unrelated activity and skips disabled reports', async () => {
    vi.stubEnv('COMPLETION_REPORTS_ENABLED', 'false');
    const db = createFakeSupabase({customer_emails:Array.from({length:31},(_,i)=>({id:i,customer_id:id,status:'draft'}))});
    const from = db.from;
    db.from = vi.fn(name => { if (name === 'crm_quotations') throw new Error('private'); return from(name); });
    const result = await customerActivity(db, {customer, bookings:[]});
    expect(result.entries).toHaveLength(30);
    expect(result.limited).toBe(true);
    expect(result.unavailable).toEqual(['quotations']);
    expect(db.from).not.toHaveBeenCalledWith('cleaning_completion_reports');
  });
});
