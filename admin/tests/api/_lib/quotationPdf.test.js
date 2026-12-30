import { describe, expect, it, vi } from 'vitest';
import PDFDocument from 'pdfkit';
import { renderQuotationPdf } from '../../../api/_lib/quotationPdf.js';
import { quotationLinePence, quotationOptionPence } from '../../../shared/quotationMoney.js';
import { extractPdfText } from './pdfTextExtract.js';

const sample = (data = {}, record = {}) => ({
  id: 'synthetic', reference: 'Q-000001', status: 'issued', createdAt: '2026-12-12T12:00:00Z', issuedAt: '2026-12-13T12:00:00Z',
  document: {
    customerName: 'Example client', customerEmail: 'client@example.invalid', address: 'Example property, London',
    service: 'Upholstery cleaning', scope: 'Fabric inspection and cleaning of the listed seating.',
    exclusions: 'Curtains are outside this quotation.', terms: 'Access by arrangement with the client.', validUntil: '2026-12-27',
    options: [{ name: 'Living room', items: [{ description: '3-seater sofa', quantity: 1, unitPence: 9500 }, { description: 'Armchair', quantity: 1, unitPence: 4500 }] }],
    ...data,
  }, ...record,
});
const pageCount = buffer => (buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;

describe('formal quotation PDF', () => {
  it('separates the site and billing company, shows one whole-line discount and keeps accounts email private', async () => {
    const pdf = await renderQuotationPdf(sample({
      billingName: 'Sample Facilities', billingAddress: 'Example Head Office',
      billingEmail: 'private@example.invalid', paymentTerms: 'Within fourteen days.',
      options: [{ name: 'Project', items: [{ description: 'Rooms', quantity: 2, unitPence: 12525, discountPence: 1005 }] }],
    }));
    const text = extractPdfText(pdf);
    for (const value of ['Sample Facilities', 'Example Head Office', 'Example property', 'Within fourteen days.',
      'Line discount', '£10.05', '£240.45']) expect(text).toContain(value);
    expect(text).not.toContain('private@example.invalid');
    expect(text).not.toContain('VAT');
    expect(pageCount(pdf)).toBe(1);
  });

  it('fits an ordinary quotation on one A4 page with the complete price and acceptance instructions', async () => {
    const pdf = await renderQuotationPdf(sample({}, { internalNotes: 'internal-only-sentinel' }));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);
    const text = extractPdfText(pdf);
    for (const phrase of ['Q-000001', '£140.00', '3-seater sofa', '£95.00', 'Armchair', '£45.00', 'Prepared for',
      'Example property', '13 Dec 2026', '27 Dec 2026', 'How to accept', 'contact@vveclean.co.uk', 'VVE Limited',
      'Work included', 'Exclusions', 'Terms']) expect(text).toContain(phrase);
    expect(text).not.toContain('internal-only-sentinel');
  });

  it('shows the commercial scope before the price breakdown and keeps acceptance separate from agreeing a date', async () => {
    const data = {
      customerName: 'Alder House Management', address: 'Alder House, London', service: 'Communal carpet cleaning',
      scope: 'Clean the entrance hall and three communal landings.', terms: '',
      options: [{ name: 'Communal areas', items: [
        { description: 'Entrance hall carpet', quantity: 1, unitPence: 14000 },
        { description: 'Landing carpets', quantity: 3, unitPence: 4500 },
      ] }],
    };
    const pdf = await renderQuotationPdf(sample(data));
    const text = extractPdfText(pdf);
    expect(pageCount(pdf)).toBe(1);
    expect(text).toContain('£275.00');
    expect(text).toContain('£135.00');
    expect(text.indexOf('Work included')).toBeGreaterThan(-1);
    expect(text.indexOf('Price breakdown')).toBeGreaterThan(text.indexOf('Work included'));
    expect(text).toContain('agree the date and final details');
    expect(text).not.toContain('Terms');
  });

  it('keeps issued PDF bytes stable when sent and when acceptance is recorded', async () => {
    const quotation = sample();
    const original = await renderQuotationPdf(quotation);
    expect(await renderQuotationPdf({ ...quotation, status: 'sent', sentAt: '2026-12-14T09:00:00Z', revision: 3 })).toEqual(original);
    expect(await renderQuotationPdf({ ...quotation, status: 'accepted', acceptedOption: 0, revision: 4 })).toEqual(original);
  });

  it('shows each option independently; drafts with missing prices never present them as free', async () => {
    const options = [
      { name: 'Option one', items: [{ description: 'First item', quantity: 1, unitPence: 7000 }] },
      { name: 'Option two', items: [{ description: 'Second item', quantity: 1, unitPence: 9500 }] },
      { name: 'Awaiting assessment', items: [{ description: 'Review needed', quantity: 1, unitPence: null }] },
    ];
    const text = extractPdfText(await renderQuotationPdf(sample({ options }, { status: 'draft', issuedAt: null })));
    for (const phrase of ['Draft quotation', '£70.00', '£95.00', 'To price']) expect(text).toContain(phrase);
    expect(text).not.toContain('£165.00');
    expect(text).not.toContain('£0.00');
    expect(text).not.toContain('How to accept');
  });

  it('keeps multiline content and long unbroken strings above the footer and within the page', async () => {
    const fragments = [];
    const original = PDFDocument.prototype._fragment;
    const spy = vi.spyOn(PDFDocument.prototype, '_fragment').mockImplementation(function (value, x, y, options) {
      if (String(value).trim()) fragments.push({ x, y, right: x + this.widthOfString(value, options) });
      return original.call(this, value, x, y, options);
    });
    try {
      const data = {
        address: 'A\n'.repeat(120) + 'END OF ADDRESS',
        scope: 'W'.repeat(165) + '  ' + 'Scope paragraph. '.repeat(130) + 'END OF SCOPE',
        options: [{ name: 'Commercial', items: [
          { description: 'L\n'.repeat(120) + 'END OF ITEM', quantity: 1, unitPence: 1000 },
          { description: 'LAST ITEM', quantity: 1, unitPence: 2000 },
        ] }],
      };
      const pdf = await renderQuotationPdf(sample(data));
      expect(pageCount(pdf)).toBeGreaterThan(2);
      const text = extractPdfText(pdf);
      for (const phrase of ['END OF ADDRESS', 'END OF ITEM','LAST ITEM','END OF SCOPE','(continued)']) expect(text).toContain(phrase);
      expect(fragments.every(f => f.x >= 40 && f.right <= 553 && f.y < 821)).toBe(true);
    } finally { spy.mockRestore(); }
  });
});

describe('quotation amount calculation', () => {
  it('rounds fractional quantities to pence once per row, allows zero, and keeps an incomplete total unknown', () => {
    const item = { quantity: 1.25, unitPence: 90 };
    expect(quotationLinePence(item)).toBe(113);
    expect(quotationLinePence({ quantity: 1.15, unitPence: 50 })).toBe(58);
    expect(quotationOptionPence({ items: [item, item] })).toBe(226);
    expect(quotationLinePence({ quantity: 1, unitPence: 0 })).toBe(0);
    for (const options of [[], [{ quantity: 1, unitPence: null }], [{ quantity: -1, unitPence: 500 }]]) {
      expect(quotationOptionPence({ items: options })).toBe(null);
    }
  });
});
