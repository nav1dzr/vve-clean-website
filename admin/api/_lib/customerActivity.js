import { isValidUuid } from './normalise.js';
import { normaliseEmailForDedup, normalisePhoneForDedup, phoneMatchCandidates } from './customerLifecycle.js';

const LIMIT = 30;

// A read-only index of recent records. Keep contact guesses separate from saved
// links and out of accounting. Never return email contents, notes or documents.
export async function customerActivity(db, { customer, bookings }) {
  const entries = [];
  const unavailable = [];
  let limited = false;
  const id = customer.id;
  const email = normaliseEmailForDedup(customer.email);
  const phones = phoneMatchCandidates(customer.phone);
  const digits = phones.map(normalisePhoneForDedup);
  const literal = email && JSON.stringify(email.replace(/[\\%_]/g, '\\$&'));
  const bookingIds = new Map(bookings.filter(b => isValidUuid(b.id)).map(b => [b.id, b.match]));
  const knownRequests = new Set(bookings.map(b => b.enquiryId).filter(isValidUuid));

  function related(field, keys) {
    const ids = [...keys].filter(isValidUuid);
    if (ids.length > LIMIT) limited = true;
    return ids.length ? [field + '.in.(' + ids.slice(0, LIMIT).join(',') + ')'] : [];
  }
  async function recent(label, makeQuery, date = 'updated_at') {
    try {
      const { data, error } = await makeQuery().order(date, { ascending: false }).limit(LIMIT + 1);
      if (error || !Array.isArray(data)) throw new Error('Unavailable');
      if (data.length > LIMIT) limited = true;
      return data.slice(0, LIMIT);
    } catch {
      unavailable.push(label);
      return [];
    }
  }

  const contacts = [...related('id', knownRequests), ...phones.map(p => 'phone.eq.' + p)];
  if (literal) contacts.push('email.ilike.' + literal);
  const links = related('booking_id', bookingIds.keys());
  const [changes, emails, reports, requests] = await Promise.all([
    recent('profile edits', () => db.from('invoice_events').select('id,event_type,created_at')
      .eq('document_type', 'customer').eq('document_id', id), 'created_at'),
    recent('emails', () => db.from('customer_emails').select('id,status,accepted_at,attempted_at,created_at')
      .eq('customer_id', id), 'created_at'),
    process.env.COMPLETION_REPORTS_ENABLED === 'true'
      ? recent('reports', () => db.from('cleaning_completion_reports').select('id,customer_id,booking_id,status,updated_at')
        .or(['customer_id.eq.' + id, ...links].join(','))) : [],
    contacts.length ? recent('enquiries', () => db.from('contact_enquiries').select('id,status,updated_at,email,phone')
      .or(contacts.join(','))) : [],
  ]);

  for (const row of changes) {
    if (['created', 'updated'].includes(row.event_type)) {
      entries.push({ type: 'profile', id: row.id, at: row.created_at, status: row.event_type });
    }
  }
  for (const row of emails) {
    entries.push({ type: 'email', id: row.id, at: row.accepted_at || row.attempted_at || row.created_at, status: row.status });
  }
  const requestIds = new Set(knownRequests);
  for (const row of requests) {
    const saved = knownRequests.has(row.id);
    if (!saved && !(email && normaliseEmailForDedup(row.email) === email)
        && !digits.includes(normalisePhoneForDedup(row.phone))) continue;
    requestIds.add(row.id);
    entries.push({ type: 'enquiry', id: row.id, at: row.updated_at, status: row.status, possible: !saved });
  }
  for (const row of reports) {
    if (row.customer_id ? row.customer_id !== id : !bookingIds.has(row.booking_id)) continue;
    entries.push({ type: 'report', id: row.id, at: row.updated_at, status: row.status,
      possible: !row.customer_id && bookingIds.get(row.booking_id) !== 'saved' });
  }

  const sources = [...links, ...related('request_id', requestIds)];
  if (literal) sources.push('document->>customerEmail.ilike.' + literal);
  if (sources.length) {
    const showInvoices = process.env.CRM_QUOTATION_INVOICES_ENABLED === 'true';
    const quotes = await recent('quotations', () => db.from('crm_quotations')
      .select('id,status,serial_number,updated_at,booking_id,request_id,contact:document->>customerEmail' + (showInvoices ? ',invoice_id' : ''))
      .or(sources.join(',')));
    for (const row of quotes) {
      if (row.booking_id ? !bookingIds.has(row.booking_id)
        : row.request_id ? !requestIds.has(row.request_id)
          : !email || normaliseEmailForDedup(row.contact) !== email) continue;
      const possible = row.booking_id ? bookingIds.get(row.booking_id) !== 'saved' : !knownRequests.has(row.request_id);
      entries.push({ type: 'quotation', id: row.id, at: row.updated_at, status: row.status, possible,
        reference: 'Q-' + String(row.serial_number).padStart(6, '0'),
        ...(showInvoices && !possible && isValidUuid(row.invoice_id) ? { invoiceId: row.invoice_id } : {}) });
    }
  }
  return { entries, limited, unavailable };
}
