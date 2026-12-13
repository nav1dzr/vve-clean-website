import { quotationOptionPence } from '../../shared/quotationMoney.js';
import type { QuotationDocument, QuotationOption, QuotationStatus } from '../types/quotation';

export const quotationStatusLabel: Record<QuotationStatus, string> = {
  draft: 'Draft', issued: 'Issued', sending: 'Sending', sent: 'Sent',
  send_uncertain: 'Check email delivery', accepted: 'Accepted', superseded: 'Superseded',
};

export function quotationUrl(params: Record<string, string | null | undefined> = {}) {
  const query = new URLSearchParams({ resource: 'quotations' });
  for (const [name, value] of Object.entries(params)) if (value) query.set(name, value);
  return '/api/search?' + query.toString();
}

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export function optionPrice(option: QuotationOption) {
  const total = quotationOptionPence(option);
  return total == null ? 'Awaiting price' : currency.format(total / 100);
}

export function displayDate(value: string | null) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? value + 'T12:00:00Z' : value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
}

export type QuotationForm = Omit<QuotationDocument, 'options'> & {
  options: { name: string; items: { description: string; quantity: string; price: string }[] }[];
};

export function toQuotationForm(doc: QuotationDocument): QuotationForm {
  return {
    ...doc, validUntil: doc.validUntil || '',
    options: doc.options.map(option => ({
      name: option.name,
      items: option.items.map(item => ({
        description: item.description,
        quantity: String(item.quantity),
        price: item.unitPence === null ? '' : (item.unitPence / 100).toFixed(2),
      })),
    })),
  };
}

export function toQuotationDocument(form: QuotationForm): QuotationDocument {
  return { ...form, options: form.options.map(option => ({
    name: option.name,
    items: option.items.map(item => {
      const price = item.price.trim();
      if (price && !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(price)) throw new Error('Enter prices in pounds with up to two decimal places.');
      const unitPence = price ? Math.round(Number(price) * 100) : null;
      if (unitPence !== null && !Number.isSafeInteger(unitPence)) throw new Error('Enter a smaller unit price.');
      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Enter a quantity greater than zero for every item.');
      return { description: item.description, quantity, unitPence };
    }),
  })) };
}
