import { prepareDraftInvoice } from './invoiceLifecycle.js';
import { isValidUuid } from './normalise.js';
import { getQuotation } from './quotations.js';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const stale = () => fail(409, 'The quotation or payment details have changed. Reopen the quotation before saving.');
const unavailable = () => fail(503, 'Could not verify the draft. Reopen this quotation to check before trying again.');
const reviewCustomers = () => fail(409, 'Check the saved booking contacts and reopen the quotation to confirm the billing and service records.');

// A GET reads the same ledger checks as a save. Only POST supplies validated
// invoice fields and enters the write part of the transaction.
export async function quotationInvoice(db, id, adminId, input = null) {
  if (process.env.CRM_QUOTATION_INVOICES_ENABLED !== 'true') {
    fail(503, 'Creating invoices from quotations is not enabled.');
  }
  const quotation = await getQuotation(db, id);
  const { revision, acceptedOption, bookingId, bookingRef, document } = quotation;
  const items = document.options[acceptedOption]?.items;
  if (quotation.status !== 'accepted' || !Number.isInteger(acceptedOption) || !items?.length ||
      items.some(item => !Number.isSafeInteger(item.unitPence))) stale();

  let prepared;
  if (input !== null) {
    if (input.quotationRevision !== revision || input.acceptedOption !== acceptedOption ||
        (input.bookingId ?? null) !== bookingId) stale();
    prepared = prepareDraftInvoice({ ...input, bookingId, bookingRefSnapshot: bookingRef }, adminId);
    if (!prepared.ok) fail(400, prepared.error);
    const choices = [input.billingCustomerId, input.serviceCustomerId];
    if (input.reviewedOwnerId != null || choices.some(id => id != null)) {
      if (!bookingId || !isValidUuid(input.reviewedOwnerId) || !choices.some(isValidUuid)
          || choices.some(id => id !== null && !isValidUuid(id))) reviewCustomers();
      // The RPC compares this review with the locked booking's current owner
      // and revalidates each selected ID against its saved contact list.
      prepared.invoice.reviewed_owner_id = input.reviewedOwnerId;
    }
    if (prepared.invoice.document_discount !== 0 || prepared.itemRows.length !== items.length ||
        prepared.itemRows.some((row, index) => row.description !== items[index].description ||
          row.quantity !== items[index].quantity || row.unit_price !== items[index].unitPence / 100 ||
          row.line_discount !== (items[index].discountPence ?? 0) / 100)) {
      fail(409, 'Keep the accepted items and prices unchanged. Revise the quotation for a different price.');
    }
  }

  let result;
  try {
    result = await db.rpc('quotation_invoice_draft', {
      p_id: quotation.id, p_revision: revision, p_option: acceptedOption, p_actor: adminId,
      p_invoice: prepared?.invoice ?? null, p_items: prepared?.itemRows ?? null,
    });
  } catch { unavailable(); }
  if (result?.error?.message === 'quotation_customer_review') reviewCustomers();
  if (result?.error?.message === 'quotation_booking_review') {
    fail(409, 'Review the booking status, balance, existing invoices and payment history before creating this draft.');
  }
  if (['40001', '23505'].includes(result?.error?.code)) stale();
  if (!result?.data || result.error) unavailable();
  const { invoiceId, depositPence, bookingCustomers } = result.data;
  if (isValidUuid(invoiceId)) return input === null ? { quotation, invoiceId } : { id: invoiceId };
  if (input !== null || !Number.isSafeInteger(depositPence) || depositPence < 0) unavailable();
  if (bookingCustomers === undefined) return { quotation, depositPence };
  if (!bookingId || !Array.isArray(bookingCustomers) || bookingCustomers.length > 4
      || bookingCustomers.some(c => !isValidUuid(c?.id) || typeof c.name !== 'string' || !c.name.trim()
        || !['owner', 'payer', 'tenant', 'agent'].includes(c.role))
      || bookingCustomers.filter(c => c.role === 'owner').length !== 1) unavailable();
  return { quotation, depositPence, bookingCustomers: bookingCustomers.map(({ id, name, role }) => ({ id, name, role })) };
}
