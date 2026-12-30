import { createHash } from 'node:crypto';
import { isValidDateString, isValidUuid } from './normalise.js';
import { formatBookingItemLines } from '../../../shared/formatBookingItems.js';
import { quotationLinePence } from '../../shared/quotationMoney.js';
import { bookingContent } from '../../shared/bookingPresentation.js';
import { calculateInvoiceTotals, calculateLineItemPence } from './invoiceCalculations.js';
import { renderQuotationPdf } from './quotationPdf.js';
import { buildCustomerEmail, validateCustomerEmail } from './customerEmailTemplate.js';
import { getBusinessSettings } from './businessSettings.js';
import { isMailerConfigured, sendMail } from './mailer.js';

const TABLE = 'crm_quotations';
const FIELDS = 'id,serial_number,booking_id,request_id,booking_ref,revised_from_id,status,revision,document,created_at,updated_at,issued_at,send_attempted_at,sent_at,accepted_at,accepted_option';
const PAGE_SIZE = 30;
const MAX_PENCE = 50000000;
const error = (message, status = 400) => Object.assign(new Error(message), { status });
const unavailable = () => error('Quotation storage is unavailable. Please try again after setup.', 503);
const conflict = () => error('The quotation has changed. Reload it before continuing.', 409);

function id(value) {
  if (!isValidUuid(value)) throw error('A valid record reference is required.');
  return value;
}

function text(value, maximum, label) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > maximum ||
      // eslint-disable-next-line no-control-regex
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw error('Check the ' + label + ' field (maximum ' + maximum + ' characters).');
  return value.replace(/\r\n?/g, '\n').trim();
}

function localDate(now) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', dateStyle: 'short' }).format(now);
}

function validMailbox(recipient) {
  return validateCustomerEmail({ recipient, body: 'Quotation', subject: 'Quotation', style: 'branded' }).ok;
}

export function validateQuotationDocument(input, { issue = false, now = new Date() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw error('Enter the quotation details.');
  const doc = {};
  for (const [key, max] of Object.entries({ customerName: 200, customerEmail: 254, address: 520, service: 200,
    scope: 9000, exclusions: 4000, terms: 4000, paymentTerms: 2000, validUntil: 10 })) doc[key] = text(input[key], max, key);
  for (const [key, max] of Object.entries({ billingName: 200, billingAddress: 520, billingEmail: 254 })) {
    const value = text(input[key], max, key);
    if (value) doc[key] = value;
  }
  if (doc.billingEmail && !validMailbox(doc.billingEmail)) throw error('Enter one valid invoice email address.');
  if (doc.validUntil && (!isValidDateString(doc.validUntil) || new Date(doc.validUntil).toISOString().slice(0, 10) !== doc.validUntil)) throw error('Enter a valid expiry date.');
  if (issue && (!doc.service || !doc.customerName)) throw error('Add the customer name and service before issuing.');
  if (issue && (!doc.validUntil || doc.validUntil < localDate(now))) throw error('Choose an expiry date today or later.');
  if (doc.customerEmail && !validMailbox(doc.customerEmail)) throw error('Enter one valid customer email address.');
  if (!Array.isArray(input.options) || !input.options.length || input.options.length > 6) throw error('Add between one and six quotation options.');
  let itemCount = 0;
  const names = new Set();
  doc.options = input.options.map(option => {
    const name = text(option?.name, 100, 'option name');
    if (issue && (!name || names.has(name.toLowerCase()))) throw error('Give each option a distinct name.');
    names.add(name.toLowerCase());
    if (!Array.isArray(option?.items) || option.items.length > 40 || (issue && !option.items.length)) throw error('Each issued option needs one to 40 items.');
    itemCount += option.items.length;
    if (itemCount > 100) throw error('Use at most 100 items per quotation.');
    const items = option.items.map(item => {
      const description = text(item?.description, 500, 'item description');
      const quantity = item?.quantity;
      const unitPence = item?.unitPence ?? null;
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000 || Math.round(quantity * 100) / 100 !== quantity) throw error('Enter a positive quantity up to 1,000 with at most two decimal places.');
      if (unitPence !== null && (!Number.isSafeInteger(unitPence) || unitPence < 0 || unitPence > MAX_PENCE)) throw error('Enter a valid price in pounds and pence.');
      const discountPence = item?.discountPence ?? 0;
      if (!Number.isSafeInteger(discountPence) || discountPence < 0 || discountPence > MAX_PENCE) throw error('Check the line discount in pounds and pence.');
      const line = calculateLineItemPence({ quantity, unitPrice: (unitPence ?? 0) / 100, lineDiscount: discountPence / 100 });
      if (!line.ok) throw error('Check the line price: ' + line.error + '.');
      if (unitPence !== null && line.linePence !== quotationLinePence({ quantity, unitPence, discountPence })) {
        throw error('This fractional quantity rounds differently on an invoice. Enter the line as one item at the agreed total and include its quantity in the description.');
      }
      if (issue && (!description || unitPence === null)) throw error('Describe and price every item before issuing.');
      return { description, quantity, unitPence, ...(discountPence ? { discountPence } : {}) };
    });
    const result = { name, items };
    if (items.length) {
      const calculation = calculateInvoiceTotals({ items: items.map(item => ({ quantity: item.quantity, unitPrice: (item.unitPence ?? 0) / 100, lineDiscount: (item.discountPence ?? 0) / 100 })) });
      if (!calculation.ok) throw error('Check the quoted amounts: ' + calculation.error + '.');
      if (issue && !(calculation.totals.total > 0)) throw error('An issued option needs a positive total.');
    }
    return result;
  });
  return doc;
}

function toQuotation(row) {
  return { id: row.id, reference: 'Q-' + String(row.serial_number).padStart(6, '0'), bookingId: row.booking_id, requestId: row.request_id,
    bookingRef: row.booking_ref, revisedFromId: row.revised_from_id, status: row.status, revision: row.revision, document: row.document,
    createdAt: row.created_at, updatedAt: row.updated_at, issuedAt: row.issued_at, sendAttemptedAt: row.send_attempted_at,
    canCreateInvoice: row.status === 'accepted' && process.env.CRM_QUOTATION_INVOICES_ENABLED === 'true',
    sentAt: row.sent_at, acceptedAt: row.accepted_at, acceptedOption: row.accepted_option };
}

async function sourceRow(db, table, fields, value, label) {
  const { data, error: failure } = await db.from(table).select(fields).eq('id', id(value)).maybeSingle();
  if (failure) throw unavailable();
  if (!data) throw error(label + ' was not found.', 404);
  return data;
}

function sourceIds({ bookingId, requestId }) {
  if (bookingId && requestId) throw error('Select one source request.');
  return { bookingId: bookingId == null ? null : id(bookingId), requestId: requestId == null ? null : id(requestId) };
}

function bookingService(config, original) {
  const services = { end_of_tenancy: 'End of tenancy cleaning', move_in: 'Move-in cleaning', carpet_upholstery: 'Carpet and upholstery cleaning', after_builders: 'After builders cleaning',
    office: 'Office cleaning', window: 'Window cleaning', gutter: 'Gutter cleaning' };
  return services[config?.service === 'deep' ? config.deepService : config?.service] || original?.split('\n')[0] || '';
}

export async function quotationDefaults(db, input) {
  const { bookingId, requestId } = sourceIds(input);
  const doc = { customerName: '', customerEmail: '', address: '', service: '', scope: '', exclusions: '', terms: '', paymentTerms: '', validUntil: '' };
  let amount = null;
  let bookingRef = null;
  if (requestId) {
    const row = await sourceRow(db, 'contact_enquiries', 'id,full_name,email,service,message', requestId, 'Enquiry');
    Object.assign(doc, { customerName: row.full_name, customerEmail: row.email || '', service: row.service || '', scope: row.message || '' });
  }
  if (bookingId) {
    const row = await sourceRow(db, 'bookings', 'id,booking_ref,full_name,email,address,postcode,service,total_price,quote_config', bookingId, 'Booking');
    const journey = await db.from('booking_journeys').select('snapshot,draft').eq('booking_id', bookingId).maybeSingle();
    if (journey.error) throw unavailable();
    const agreement = journey.data?.snapshot || journey.data?.draft;
    const config = row.quote_config || {};
    const service = (agreement?.service?.split('\n')[0] || bookingService(config, row.service)).slice(0, 200);
    const stored = row.service || '';
    // Preserve the actual scope and prices saved at the time; old EOT records
    // with an unknown package must never acquire today's default inclusions.
    const itemLines = stored.includes('\n') || (config.deepService === 'end_of_tenancy' && !config.eotPackage)
      ? stored : formatBookingItemLines(config).join('\n') || stored;
    const content = bookingContent(agreement || { items: itemLines });
    const street = agreement?.address || row.address || '';
    const postcode = agreement?.postcode || row.postcode || '';
    const compact = s => s.replace(/\s+/g, '').toUpperCase();
    Object.assign(doc, { customerName: row.full_name || '', customerEmail: row.email || '', service,
      address: [street, postcode && !compact(street).endsWith(compact(postcode)) ? postcode : ''].filter(Boolean).join(', '),
      scope: [...new Set([...content.cleaning, content.details, ...content.access].filter(Boolean))].join('\n'), exclusions: content.exclusions });
    const pence = agreement ? agreement.totalPence : Math.round(Number(row.total_price) * 100);
    amount = Number.isSafeInteger(pence) && pence > 0 && pence <= MAX_PENCE ? pence : null;
    bookingRef = row.booking_ref;
  }
  // A bundle may include a discount or minimum. Preserve the recorded total as
  // one editable price; do not invent unit prices by dividing up that amount.
  doc.options = [{ name: 'Cleaning service', items: [{ description: doc.service || '', quantity: 1, unitPence: amount }] }];
  return { document: doc, bookingRef };
}

async function quotationRow(db, value, extra = '') {
  return sourceRow(db, TABLE, FIELDS + extra, value, 'Quotation');
}

export async function listQuotations(db, params) {
  const page = Number(params.get('page') || '1');
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw error('Choose a valid quotation page.');
  const { bookingId, requestId } = sourceIds({ bookingId: params.get('bookingId'), requestId: params.get('requestId') });
  let query = db.from(TABLE).select(FIELDS).order('created_at', { ascending: false }).order('id', { ascending: false });
  if (bookingId) query = query.eq('booking_id', bookingId);
  if (requestId) query = query.eq('request_id', requestId);
  const offset = (page - 1) * PAGE_SIZE;
  const { data, error: failure } = await query.range(offset, offset + PAGE_SIZE);
  if (failure) throw unavailable();
  return { quotations: data.slice(0, PAGE_SIZE).map(toQuotation), page, hasMore: data.length > PAGE_SIZE };
}

export async function createQuotation(db, actor, input) {
  const key = id(input.operationId);
  const { bookingId, requestId } = sourceIds(input);
  const supplied = input.document == null ? null : validateQuotationDocument(input.document);
  const fingerprint = createHash('sha256').update(JSON.stringify({ bookingId, requestId, supplied })).digest('hex');
  const existing = async () => {
    const result = await db.from(TABLE).select(FIELDS + ',creation_fingerprint').eq('id', key).maybeSingle();
    if (result.error) throw unavailable();
    if (result.data && result.data.creation_fingerprint !== fingerprint) throw conflict();
    return result.data && toQuotation(result.data);
  };
  const duplicate = await existing();
  if (duplicate) return duplicate;
  const defaults = await quotationDefaults(db, { bookingId, requestId });
  const { data, error: failure } = await db.from(TABLE).insert({ id: key, booking_id: bookingId, request_id: requestId,
    booking_ref: defaults.bookingRef, creation_fingerprint: fingerprint, document: supplied || validateQuotationDocument(defaults.document),
    created_by: actor, updated_by: actor }).select(FIELDS).single();
  if (failure?.code === '23505') {
    const concurrent = await existing();
    if (concurrent) return concurrent;
  }
  if (failure || !data) throw unavailable();
  return toQuotation(data);
}

export async function getQuotation(db, value) {
  const quotation = toQuotation(await quotationRow(db, value));
  if (quotation.status === 'superseded') {
    const { data, error: failure } = await db.from(TABLE).select('id').eq('revised_from_id', quotation.id).maybeSingle();
    if (failure) throw unavailable();
    if (data) quotation.revisedToId = data.id;
  }
  return quotation;
}

async function update(db, row, actor, patch) {
  const { data, error: failure } = await db.from(TABLE).update({ ...patch, updated_by: actor, updated_at: new Date().toISOString(), revision: row.revision + 1 })
    .eq('id', row.id).eq('revision', row.revision).eq('status', row.status).select(FIELDS).maybeSingle();
  if (failure) throw unavailable();
  if (!data) throw conflict();
  return data;
}

function current(row, input, states) {
  if (row.revision !== input.revision || !states.includes(row.status)) throw conflict();
}

export async function saveQuotation(db, value, actor, input) {
  const row = await quotationRow(db, value);
  current(row, input, ['draft']);
  return toQuotation(await update(db, row, actor, { document: validateQuotationDocument(input.document) }));
}

export async function quotationPdf(db, value, render = renderQuotationPdf, revision = null) {
  const row = await quotationRow(db, value, ',issued_pdf');
  if (revision !== null && String(row.revision) !== String(revision)) throw conflict();
  if (row.status === 'draft') return { record: toQuotation(row), bytes: await render(toQuotation(row)) };
  if (!row.issued_pdf) throw unavailable();
  return { record: toQuotation(row), bytes: Buffer.from(row.issued_pdf, 'base64') };
}

export async function actOnQuotation(db, value, actor, input, deps = {}) {
  const row = await quotationRow(db, value);
  const now = deps.now || new Date();
  if (!Number.isSafeInteger(input.revision) || input.revision <= 0) throw error('Reload the quotation before continuing.');
  if (input.action === 'revise') {
    if (row.status !== 'superseded') current(row, input, ['issued', 'sent', 'send_uncertain']);
    const { data, error: failure } = await db.rpc('revise_crm_quotation', { p_id: row.id, p_revision: input.revision, p_actor: actor });
    if (failure) throw unavailable();
    if (!data) throw conflict();
    return getQuotation(db, data);
  }
  if (input.action === 'issue') {
    current(row, input, ['draft']);
    const document = validateQuotationDocument(row.document, { issue: true, now });
    const issued_at = now.toISOString();
    const record = toQuotation({ ...row, document, issued_at, status: 'issued' });
    const bytes = await (deps.render || renderQuotationPdf)(record);
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 2250000) throw error('The quotation PDF could not be issued. Shorten the document and try again.', 422);
    return toQuotation(await update(db, row, actor, { status: 'issued', document, issued_at, issued_pdf: bytes.toString('base64') }));
  }
  if (input.action === 'confirm_delivery') {
    current(row, input, ['sending', 'send_uncertain']);
    if (input.confirmed !== true || (row.status === 'sending' && now.getTime() - Date.parse(row.send_attempted_at) < 300000)) {
      throw error('Check Sent Mail and verify delivery before marking this quotation sent.', 409);
    }
    return toQuotation(await update(db, row, actor, { status: 'sent', sent_at: row.send_attempted_at || now.toISOString() }));
  }
  if (input.action === 'record_acceptance') {
    current(row, input, ['issued', 'sent']);
    if (row.document.validUntil < localDate(now)) throw error('This quotation has expired. Issue a revision before recording acceptance.', 409);
    const option = input.acceptedOption;
    if (!Number.isInteger(option) || !row.document.options[option]) throw error('Choose the option the customer accepted.');
    return toQuotation(await update(db, row, actor, { status: 'accepted', accepted_option: option, accepted_at: now.toISOString() }));
  }
  if (input.action !== 'send') throw error('Unknown quotation action.');
  if (input.confirmedRecipient !== row.document.customerEmail || !validMailbox(input.confirmedRecipient)) throw error('Check the recipient before sending.');
  if (row.status === 'sent') return toQuotation(row);
  current(row, input, ['issued']);
  if (row.document.validUntil < localDate(now)) throw error('This quotation has expired. Issue a revision before sending.', 409);
  if (!(deps.isConfigured || isMailerConfigured)()) throw error('Customer email is not configured.', 503);
  const { bytes, record } = await quotationPdf(db, row.id, deps.render, row.revision);
  const subject = 'Your VVE Clean quotation ' + record.reference;
  const body = 'Please find your quotation attached. It sets out the cleaning work, price and how long the offer is valid.\n\n'
    + (record.document.options.length > 1 ? 'To accept, reply with the name of your preferred option.' : 'To accept, reply to this email.')
    + ' If you would like a change, tell us what you would like us to adjust. We will contact you to agree the appointment.';
  const message = buildCustomerEmail({ subject, body, style: 'branded' }, getBusinessSettings());
  const sending = await update(db, row, actor, { status: 'sending', send_attempted_at: now.toISOString() });
  let delivery;
  try {
    delivery = await (deps.send || sendMail)({ to: row.document.customerEmail, subject, text: message.text, html: message.html,
      fromName: 'VVE Clean', messageId: '<quotation-' + row.id + '@vveclean.co.uk>',
      attachments: [{ filename: record.reference + '.pdf', content: bytes, contentType: 'application/pdf' }] });
  } catch {
    delivery = { ok: false, uncertain: true };
  }
  if (!delivery.ok) {
    const ambiguous = delivery.uncertain !== false;
    await update(db, sending, actor, { status: ambiguous ? 'send_uncertain' : 'issued' });
    throw error(ambiguous ? 'Delivery could not be verified. Check Sent Mail before taking another action.' : 'The email was not sent. Check the address or mail settings before retrying.', 503);
  }
  return toQuotation(await update(db, sending, actor, { status: 'sent', sent_at: new Date().toISOString() }));
}
