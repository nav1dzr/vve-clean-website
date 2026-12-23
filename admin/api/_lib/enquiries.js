import { createHash, randomUUID } from 'node:crypto';
import { verifyAdminRequest } from './adminAuth.js';
import { corsHeaders } from './cors.js';
import { readJsonBody } from './body.js';
import { getServiceClient } from './supabaseAdmin.js';
import { readEnquiryBooking } from './enquiryBooking.js';
import { deliverEnquiry } from './enquiryNotifications.js';
import { publicEnquiryPath, validatedEnquiryAttribution } from './enquiryAttribution.js';
import { isHostedPreview } from './previewIsolation.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ['new', 'contacted', 'qualified', 'closed'];
// Project a single boolean to staff. Never include the source JSON or click ID.
const STAFF_FIELDS = 'id,full_name,email,phone,service,message,status,delivery,notes,created_at,updated_at,advertising_consent:attribution->measurement_consent->advertising';
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export function validateEnquiry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request body.');
  const full_name = clean(body.fullName, 150);
  const email = clean(body.email, 254).toLowerCase();
  const message = clean(body.message, 5000);
  if (full_name.length < 2) throw new Error('Full name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A valid email address is required.');
  if (message.length < 5) throw new Error('Please enter a message.');
  if (typeof body.message === 'string' && body.message.length > 5000) throw new Error('Please keep your message under 5,000 characters.');
  if (body.requestKey !== undefined && (typeof body.requestKey !== 'string' || !UUID.test(body.requestKey))) throw new Error('Invalid request identifier.');
  const row = { full_name, email, phone: clean(body.phone, 40), service: clean(body.service, 80), message,
    source_page: publicEnquiryPath(body.sourcePage), marketing_opt_in: body.marketingOptIn === true };
  const attribution = isHostedPreview() || body.measurement_is_test === true || body.measurement_consent_withdrawn_at != null
    ? {} : validatedEnquiryAttribution(body.attribution, Date.now(), row);
  return { ...row, attribution, request_key: body.requestKey || randomUUID(),
    request_fingerprint: createHash('sha256').update(JSON.stringify(row)).digest('hex') };
}

export async function saveEnquiry(supabase, row, validateNewRequest) {
  // A retry must not become a second enquiry when measurement consent changes.
  // Compare only actual enquiry content as a fallback for attribution-only
  // differences, preserving existing fingerprint values and stored records.
  const content = value => JSON.stringify([
    value.full_name, value.email, value.phone, value.service, value.message,
    publicEnquiryPath(value.source_page), value.marketing_opt_in,
  ]);
  const find = async () => {
    const { data, error } = await supabase.from('contact_enquiries').select('*').eq('request_key', row.request_key).maybeSingle();
    if (error) throw new Error('Enquiries are temporarily unavailable. Please try again or call us.');
    if (data && data.request_fingerprint !== row.request_fingerprint && content(data) !== content(row)) throw new Error('This enquiry changed. Please refresh the form before sending again.');
    // Do not reattribute an existing enquiry on retry. A retry without valid
    // consent can only remove a previous grant, never confer a new one.
    if (data && Object.keys(data.attribution || {}).length && !row.attribution.measurement_consent) {
      const cleared = await supabase.from('contact_enquiries').update({ attribution: {} })
        .eq('id', data.id).eq('request_key', row.request_key);
      if (cleared.error) throw new Error('Your enquiry is saved. Please retry to update your privacy choice.');
      return { ...data, attribution: {} };
    }
    return data;
  };
  const existing = await find();
  if (existing) return { row: existing, replayed: true };
  // A previously saved enquiry can still be acknowledged after its visit date.
  const newRequestError = validateNewRequest?.();
  if (newRequestError) return { error: newRequestError };
  const { data, error } = await supabase.from('contact_enquiries').insert(row).select('*').single();
  if (error || !data) {
    const concurrent = await find();
    if (concurrent) return { row: concurrent, replayed: true };
    throw new Error('We could not save your enquiry. Please try again or call us.');
  }
  return { row: data, replayed: false };
}

export async function enquiriesHandler(req, res) {
  const headers = { ...corsHeaders(req.headers.origin || ''), 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
  const send = (status, data) => { res.writeHead(status, headers); return res.end(JSON.stringify(data)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
  if (!['GET', 'POST'].includes(req.method)) return send(405, { error: 'Method not allowed' });
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return send(auth.status, { error: auth.error });
  const db = getServiceClient();
  if (!db) return send(503, { error: 'Enquiries are not configured.' });
  try {
    const params = new URL(req.url, 'https://admin.local').searchParams;
    if (req.method === 'GET') {
      const id = params.get('enquiryId');
      if (id !== null) {
        if (!UUID.test(id)) return send(400, { error: 'A valid enquiry is required.' });
        const { data, error } = await db.from('contact_enquiries')
          .select(STAFF_FIELDS)
          .eq('id', id).maybeSingle();
        if (error) return send(503, { error: 'Could not load this enquiry.' });
        if (!data) return send(404, { error: 'Enquiry not found.' });
        const linked = await readEnquiryBooking(db, id);
        if (!linked.ok) return send(linked.status, { error: linked.error });
        return send(200, { enquiry: data, booking: linked.booking });
      }
      const offset = Math.floor(Math.max(0, Math.min(100000, Number(params.get('offset')) || 0)));
      let query = db.from('contact_enquiries').select(STAFF_FIELDS + ',source_page', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 29);
      if (STATUSES.includes(params.get('status'))) query = query.eq('status', params.get('status'));
      const { data, error, count } = await query;
      if (error) throw new Error('Enquiries could not be loaded.');
      return send(200, { enquiries: data || [], total: count || 0 });
    }
    let body;
    try { body = await readJsonBody(req, 32768); }
    catch { return send(400, { error: 'Send a valid request with notes under 5,000 characters.' }); }
    if (!body || !UUID.test(body.id)) return send(400, { error: 'A valid enquiry is required.' });
    if (body.action === 'withdraw-measurement') {
      if (body.confirmWithdrawal !== true || typeof body.expectedUpdatedAt !== 'string'
        || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) {
        return send(400, { error: 'Refresh the enquiry and confirm the customer’s withdrawal.' });
      }
      const { data, error } = await db.from('contact_enquiries')
        .update({ attribution: {}, updated_at: new Date().toISOString() })
        .eq('id', body.id).eq('updated_at', body.expectedUpdatedAt).select('id').maybeSingle();
      if (error) return send(503, { error: 'Could not withdraw measurement consent. Please retry.' });
      if (!data) return send(409, { error: 'The enquiry changed. Refresh and check it before trying again.' });
      return send(200, { ok: true });
    }
    if (body.action === 'retry') {
      const { data, error } = await db.from('contact_enquiries').select('*').eq('id', body.id).single();
      if (error || !data) return send(404, { error: 'Enquiry not found.' });
      if (Object.values(data.delivery || {}).some(channel => ['sending', 'failed'].includes(channel?.status)) && body.confirmRetry !== true) return send(409, { error: 'Check the destinations before retrying an unconfirmed notification.' });
      return send(200, { delivery: await deliverEnquiry(db, data, { retryUnconfirmed: body.confirmRetry === true }) });
    }
    if (body.action !== 'update' || !STATUSES.includes(body.status)) return send(400, { error: 'Choose a valid enquiry status.' });
    if (typeof body.expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) return send(400, { error: 'Refresh the enquiry before saving.' });
    if (typeof body.notes !== 'string' || body.notes.length > 5000) return send(400, { error: 'Keep staff notes under 5,000 characters.' });
    const { data: updated, error } = await db.from('contact_enquiries').update({ status: body.status, notes: clean(body.notes, 5000), updated_at: new Date().toISOString() }).eq('id', body.id).eq('updated_at', body.expectedUpdatedAt).select('id').maybeSingle();
    if (error) throw new Error('Enquiry could not be updated.');
    if (!updated) return send(409, { error: 'This enquiry changed since you opened it. Copy your notes, refresh and review the latest version before saving.' });
    return send(200, { ok: true });
  } catch (error) { return send(503, { error: error.message || 'Enquiries are temporarily unavailable.' }); }
}
