import PDFDocument from 'pdfkit';
import { getBusinessSettings } from './businessSettings.js';
import { drawPdfBrand, plainPdfText, wrapPdfLines } from './documentPdfBrand.js';
import { quotationLinePence, quotationOptionPence } from '../../shared/quotationMoney.js';

const LEFT = 44;
const BOTTOM = 759;
const NAVY = '#102d49';
const BLUE = '#1268d9';
const MUTED = '#4c6274';
const INK = '#20384c';
const RULE = '#d4e0e9';
const PALE = '#edf5fc';
const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Europe/London' });

function dateLabel(value) {
  if (!value) return '';
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? dateFormat.format(time) : '';
}

function amount(pence) {
  return pence === null ? 'To price' : gbp.format(pence / 100);
}

export async function renderQuotationPdf(quotation) {
  const data = quotation.document;
  const options = data.options;
  const draft = quotation.status === 'draft';
  const company = getBusinessSettings();
  const reference = quotation.reference;
  // Metadata follows the saved issue date so downloads of an issued version
  // stay byte-for-byte equivalent after it is emailed or accepted.
  const stamp = new Date(quotation.issuedAt || quotation.createdAt);
  const pdf = new PDFDocument({
    size: 'A4', margin: 0, bufferPages: true, compress: false,
    info: { Title: (draft ? 'Draft quotation ' : 'Quotation ') + reference, Author: company.tradingName,
      ...(Number.isFinite(stamp.getTime()) && { CreationDate: stamp, ModDate: stamp }) },
  });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    pdf.on('data', data => chunks.push(data));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
  });
  const right = pdf.page.width - LEFT;
  const width = right - LEFT;
  let y = 0;

  function text(value, x, top, size = 10, color = INK, font = REGULAR) {
    pdf.font(font).fontSize(size).fillColor(color).text(plainPdfText(value), x, top, { lineBreak: false });
  }
  function rightText(value, x, top, size, color, font = REGULAR) {
    pdf.font(font).fontSize(size);
    text(value, x - pdf.widthOfString(value), top, size, color, font);
  }
  function lines(value, available, size = 10, font = REGULAR) {
    pdf.font(font).fontSize(size);
    return wrapPdfLines(pdf, value, available);
  }
  function rule(top) {
    pdf.lineWidth(0.65).strokeColor(RULE).moveTo(LEFT, top).lineTo(right, top).stroke();
  }
  function pageBreak() {
    pdf.addPage();
    text(company.tradingName, LEFT, 36, 12, BLUE, BOLD);
    rightText((draft ? 'Draft quotation' : 'Quotation') + '  /  ' + reference, right, 38, 9, MUTED);
    rule(61);
    y = 79;
  }
  function ensure(height) {
    if (y + height > BOTTOM) pageBreak();
  }
  function body(value, size = 10, color = INK, font = REGULAR, leading = 14) {
    for (const line of lines(value, width, size, font)) {
      ensure(leading);
      text(line, LEFT, y, size, color, font);
      y += leading;
    }
  }
  function section(title, content) {
    if (!content?.trim()) return;
    ensure(38);
    text(title, LEFT, y, 12, NAVY, BOLD);
    y += 20;
    body(content);
    y += 12;
  }

  function summary(option, index) {
    const label = options.length === 1 ? 'Quoted total' : 'Option ' + (index + 1) + '  /  ' + option.name;
    const labelWidth = width - 160;
    const labelLines = lines(label, labelWidth, 11, BOLD);
    const height = Math.max(42, labelLines.length * 14 + 18);
    ensure(height + 2);
    pdf.rect(LEFT, y, width, height).fill(PALE);
    pdf.rect(LEFT, y, 3, height).fill(BLUE);
    const labelY = y + (height - labelLines.length * 14) / 2 + 1;
    labelLines.forEach((line, i) => text(line, LEFT + 14, labelY + i * 14, 11, NAVY, BOLD));
    rightText(amount(quotationOptionPence(option)), right - 14, y + (height - 20) / 2, 17, NAVY, BOLD);
    y += height + 2;
  }

  function contacts() {
    const col = (width - 26) / 2;
    const recipient = [data.customerName, data.customerEmail].filter(Boolean).join('\n');
    const blocks = [
      { title: 'Prepared for', value: recipient, x: LEFT },
      { title: 'Service address', value: data.address, x: LEFT + col + 26 },
    ].filter(block => block.value);
    if (!blocks.length) return;
    const rows = blocks.map(b => ({ ...b, lines: lines(b.value, col) }));
    const height = 19 + Math.max(...rows.map(r => r.lines.length)) * 14;
    if (height > 300) {
      for (const block of rows) section(block.title, block.value);
      return;
    }
    ensure(height);
    for (const block of rows) {
      text(block.title, block.x, y, 9, MUTED, BOLD);
      block.lines.forEach((line, i) => text(line, block.x, y + 17 + i * 14, 10, INK));
    }
    y += height + 12;
  }

  function table(option, index) {
    const quantityX = right - 150;
    const unitX = right - 81;
    const descriptionWidth = width - 206;
    const label = options.length > 1 ? 'Option ' + (index + 1) + '  /  ' + option.name : 'Price breakdown';
    function tableHead(continued = false) {
      const titleLines = lines(label + (continued ? ' (continued)' : ''), width, 12, BOLD);
      ensure(titleLines.length * 15 + 45);
      for (const line of titleLines) { text(line, LEFT, y, 12, NAVY, BOLD); y += 15; }
      y += 7;
      text('Service or item', LEFT, y, 8.5, MUTED, BOLD);
      rightText('Qty', quantityX, y, 8.5, MUTED, BOLD);
      rightText('Unit price', unitX, y, 8.5, MUTED, BOLD);
      rightText('Amount', right, y, 8.5, MUTED, BOLD);
      y += 16;
      rule(y);
      y += 7;
    }
    const firstLines = lines(option.items?.[0]?.description || '', descriptionWidth);
    const headingLines = lines(label, width, 12, BOLD);
    ensure(headingLines.length * 15 + 30 + Math.min(firstLines.length, 6) * 14 + 10);
    tableHead();
    for (const item of option.items || []) {
      const desc = lines(item.description, descriptionWidth);
      const height = desc.length * 14 + 11;
      // Keep ordinary table rows whole. A long, manually formatted description
      // can itself span pages; repeat the column header, charge the line once.
      if (y + Math.min(height, 250) > BOTTOM) { pageBreak(); tableHead(true); }
      rightText(String(item.quantity ?? '—'), quantityX, y, 10, INK);
      rightText(amount(item.unitPence ?? null), unitX, y, 10, INK);
      rightText(amount(quotationLinePence(item)), right, y, 10, NAVY, BOLD);
      for (const line of desc) {
        if (y + 16 > BOTTOM) { pageBreak(); tableHead(true); }
        text(line, LEFT, y, 10, INK);
        y += 14;
      }
      y += 4;
      rule(y);
      y += 7;
    }
    y += 14;
  }

  try {
    drawPdfBrand(pdf, LEFT, 26);
    rightText(reference, right, 28, 13, NAVY, BOLD);
    const issued = dateLabel(quotation.issuedAt);
    if (!draft && issued) rightText('Issued ' + issued, right, 47, 9.5, MUTED);
    else rightText('Draft for review', right, 47, 9.5, MUTED);
    if (data.validUntil) rightText('Valid until ' + dateLabel(data.validUntil), right, 63, 9.5, MUTED);
    rule(88);
    y = 107;
    body(draft ? 'Draft quotation' : 'Cleaning quotation', 25, NAVY, BOLD, 33);
    if (data.service) body(data.service, 12, MUTED, REGULAR, 16);
    y += 11;
    options.forEach(summary);
    y += 16;
    contacts();
    options.forEach(table);
    section('Work included', data.scope);
    section('Exclusions', data.exclusions);
    section('Terms', data.terms);
    if (!draft) {
      section('How to accept', options.length > 1
        ? 'Reply to your quotation email with the option you would like, or tell us what you would like to change.'
        : 'Reply to your quotation email to accept, or tell us what you would like to change.');
    }

    const { start, count } = pdf.bufferedPageRange();
    for (let i = 0; i < count; i++) {
      pdf.switchToPage(start + i);
      rule(779);
      text(company.phone + '   ·   ' + company.email, LEFT, 791, 9, NAVY, BOLD);
      text(company.legalName + ' trading as ' + company.tradingName + '   ·   Company no. ' + company.companyNumber, LEFT, 807, 8, MUTED);
      rightText((i + 1) + ' / ' + count, right, 792, 9, MUTED);
    }
    pdf.end();
    return await result;
  } catch (error) {
    pdf.end();
    await result.catch(() => {});
    throw error;
  }
}
