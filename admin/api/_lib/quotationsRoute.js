import { quotationInvoice } from './quotationInvoice.js';
import { verifyAdminRequest } from './adminAuth.js';
import { corsHeaders } from './cors.js';
import { getServiceClient } from './supabaseAdmin.js';
import { readJsonBody } from './body.js';
import { actOnQuotation, createQuotation, getQuotation, listQuotations, quotationDefaults, quotationPdf, saveQuotation } from './quotations.js';

export async function quotationsHandler(req, res) {
  const headers = { ...corsHeaders(req.headers.origin || ''), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json' };
  const reply = (status, value) => {
    res.writeHead(status, headers);
    return res.end(JSON.stringify(value));
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    return res.end();
  }
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return reply(auth.status, { error: auth.error });
  const db = getServiceClient();
  if (!db) return reply(503, { error: 'Quotation storage is unavailable.' });
  const params = new URL(req.url, 'https://admin.local').searchParams;
  const quotationId = params.get('id');
  const invoice = params.get('invoice') === '1';
  try {
    if (invoice && (!quotationId || !['GET', 'POST'].includes(req.method))) return reply(400, { error: 'Invalid quotation invoice request.' });
    if (req.method === 'GET') {
      if (invoice) return reply(200, await quotationInvoice(db, quotationId, auth.admin.id));
      if (!quotationId && params.get('defaults') === '1') {
        return reply(200, await quotationDefaults(db, { bookingId: params.get('bookingId'), requestId: params.get('requestId') }));
      }
      if (quotationId && params.get('format') === 'pdf') {
        const { record, bytes } = await quotationPdf(db, quotationId, undefined, params.get('revision'));
        res.writeHead(200, { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="' + record.reference + '.pdf"' });
        return res.end(bytes);
      }
      if (quotationId) return reply(200, { quotation: await getQuotation(db, quotationId) });
      return reply(200, await listQuotations(db, params));
    }
    if (req.method !== 'POST' && !(req.method === 'PATCH' && quotationId)) return reply(405, { error: 'Method not allowed.' });
    let body;
    try {
      body = await readJsonBody(req, 350000);
    } catch {
      return reply(400, { error: 'Enter a valid quotation within the size limit.' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: 'Invalid quotation request.' });
    if (invoice) return reply(200, await quotationInvoice(db, quotationId, auth.admin.id, body));
    if (req.method === 'PATCH') return reply(200, { quotation: await saveQuotation(db, quotationId, auth.admin.id, body) });
    if (quotationId) return reply(200, { quotation: await actOnQuotation(db, quotationId, auth.admin.id, body) });
    return reply(201, { quotation: await createQuotation(db, auth.admin.id, body) });
  } catch (err) {
    return reply(err.status || 500, { error: err.status ? err.message : 'The quotation could not be processed. Reload it to check its status.' });
  }
}
