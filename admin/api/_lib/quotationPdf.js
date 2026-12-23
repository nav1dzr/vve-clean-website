import PDFDocument from 'pdfkit';
import { getBusinessSettings } from './businessSettings.js';
import { drawPdfBrand, plainPdfText, wrapPdfLines } from './documentPdfBrand.js';
import { quotationLinePence, quotationOptionPence } from '../../shared/quotationMoney.js';

const LEFT = 44;
const BOTTOM = 754;
const PAPER = '#fdfbf7';
const NAVY = '#153349';
const INK = '#283a40';
const MUTED = '#4f6064';
const BLUE = '#125d92';
const RULE = '#d8d9cf';
const SAND = '#f2ead9';
const SKY = '#e7f1f1';
const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const DISPLAY = 'Times-Roman';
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
  const stamp = new Date(quotation.issuedAt || quotation.createdAt);
  const pdf = new PDFDocument({
    size: 'A4', margin: 0, bufferPages: true, compress: false,
    info: { Title: (draft ? 'Draft quotation ' : 'Quotation ') + reference, Author: company.tradingName,
      ...(Number.isFinite(stamp.getTime()) && { CreationDate: stamp, ModDate: stamp }) },
  });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    pdf.on('data', chunk => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
  });
  const right = pdf.page.width - LEFT;
  const width = right - LEFT;
  let y = 0;

  function text(value, x, top, size = 11, color = INK, font = REGULAR) {
    pdf.font(font).fontSize(size).fillColor(color).text(plainPdfText(value), x, top, { lineBreak: false });
  }
  function rightText(value, x, top, size, color, font = REGULAR) {
    pdf.font(font).fontSize(size);
    text(value, x - pdf.widthOfString(value), top, size, color, font);
  }
  function lines(value, available, size, font = REGULAR) {
    pdf.font(font).fontSize(size);
    return wrapPdfLines(pdf, value, available);
  }
  function rule(top, x = LEFT, end = right, colour = RULE) {
    pdf.lineWidth(0.65).strokeColor(colour).moveTo(x, top).lineTo(end, top).stroke();
  }
  function paper() {
    pdf.rect(0, 0, pdf.page.width, pdf.page.height).fill(PAPER);
  }
  function pageBreak() {
    pdf.addPage();
    paper();
    text(company.tradingName, LEFT, 35, 14, NAVY, DISPLAY);
    rightText((draft ? 'Draft quotation' : 'Quotation') + '  /  ' + reference, right, 38, 9, MUTED);
    rule(60);
    y = 80;
  }
  function ensure(height) {
    if (y + height > BOTTOM) pageBreak();
  }
  function price(option, index) {
    const label = options.length === 1 ? 'Quoted total' : 'Option ' + (index + 1) + '  /  ' + option.name;
    const rowLines = lines(label, width - 152, 11, BOLD);
    const h = 18 + rowLines.length * 14;
    ensure(h + 3);
    pdf.rect(LEFT, y, width, h).fill(SAND);
    rowLines.forEach((l, i) => text(l, LEFT + 12, y + 9 + i * 14, 11, NAVY, BOLD));
    rightText(amount(quotationOptionPence(option)), right - 12, y + (h - 18) / 2, 16, NAVY, DISPLAY);
    y += h + 3;
  }
  function cover() {
    paper();
    drawPdfBrand(pdf, LEFT, 31);
    rightText(reference, right, 32, 14, NAVY, BOLD);
    const issued = dateLabel(quotation.issuedAt);
    rightText(!draft && issued ? 'Issued ' + issued : 'Draft for review', right, 52, 9, MUTED);
    if (data.validUntil) rightText('Valid until ' + dateLabel(data.validUntil), right, 66, 9, MUTED);
    rule(98, LEFT, right, NAVY);
    text(draft ? 'Draft quotation' : 'Your quotation', LEFT, 124, 11, BLUE, BOLD);
    const one = options.length === 1;
    const title = data.service || 'Cleaning service';
    const titleLines = lines(title, one ? width - 180 : width, 38, DISPLAY);
    const headlineTop = 148;
    const boxWidth = 144;
    if (one) {
      const boxX = right - boxWidth;
      pdf.rect(boxX, headlineTop + 1, boxWidth, 70).fill(SAND);
      text('Quoted total', boxX + 14, headlineTop + 12, 9, MUTED, BOLD);
      const total = amount(quotationOptionPence(options[0]));
      let size = 28;
      while (pdf.font(DISPLAY).fontSize(size).widthOfString(total) > boxWidth - 28 && size > 12) size--;
      text(total, boxX + 14, headlineTop + 30, size, NAVY, DISPLAY);
    }
    y = headlineTop;
    for (const line of titleLines) {
      ensure(41);
      text(line, LEFT, y, 38, NAVY, DISPLAY);
      y += 40;
    }
    y = Math.max(y, headlineTop + (one ? 71 : 0)) + 20;
    if (!one) { options.forEach(price); y += 14; }
  }
  function contacts() {
    const col = (width - 26) / 2;
    const blocks = [
      { title: 'Prepared for', value: [data.customerName, data.customerEmail].filter(Boolean).join('\n'), x: LEFT },
      { title: 'Service address', value: data.address, x: LEFT + col + 26 },
    ].filter(block => block.value);
    if (!blocks.length) return;
    const rows = blocks.map(block => ({ ...block, lines: lines(block.value, col, 11) }));
    const height = 43 + Math.max(...rows.map(row => row.lines.length)) * 14;
    if (height > 260) {
      for (const block of rows) section(block.title, block.value);
      return;
    }
    ensure(height);
    rule(y);
    for (const block of rows) {
      text(block.title, block.x, y + 12, 9, BLUE, BOLD);
      block.lines.forEach((line, i) => text(line, block.x, y + 29 + i * 14, 11, INK));
    }
    y += height;
    rule(y);
    y += 21;
  }
  // A left-hand section title leaves a consistent reading measure even on a
  // densely written commercial quote. Paragraphs flow over page breaks.
  function section(title, content) {
    if (!content?.trim()) return;
    const x = LEFT + 143;
    const body = lines(content, right - x, 11);
    ensure(22 + Math.min(2, body.length) * 15);
    text(title, LEFT, y, 16, NAVY, DISPLAY);
    for (const line of body) {
      ensure(15);
      text(line, x, y + 2, 11, INK);
      y += 15;
    }
    y += 13;
    rule(y);
    y += 16;
  }
  function table(option, index) {
    const quantityX = right - 158;
    const unitX = right - 83;
    const descWidth = width - 208;
    const title = options.length > 1 ? 'Option ' + (index + 1) + '  /  ' + option.name : 'Price breakdown';
    const titleSize = 20;
    const dense = (option.items?.length || 0) > 10;
    function header(continued = false) {
      const labels = lines(title + (continued ? ' (continued)' : ''), width, titleSize, DISPLAY);
      for (const line of labels) { text(line, LEFT, y, titleSize, NAVY, DISPLAY); y += 23; }
      y += 7;
      pdf.rect(LEFT, y, width, 23).fill(SKY);
      text('Service or item', LEFT + 8, y + 7, 9, NAVY, BOLD);
      rightText('Qty', quantityX, y + 7, 9, NAVY, BOLD);
      rightText('Unit price', unitX, y + 7, 9, NAVY, BOLD);
      rightText('Amount', right - 8, y + 7, 9, NAVY, BOLD);
      y += 32;
    }
    function description(item) {
      const desc = lines(item?.description || 'Item to describe', descWidth, 11);
      if (item?.discountPence) desc.push('Line discount  ' + amount(item.discountPence));
      return desc;
    }
    const rowSpace = desc => Math.min(desc.length * 15 + 14, 246);
    ensure(lines(title, width, titleSize, DISPLAY).length * 23 + 42 + rowSpace(description(option.items?.[0])));
    header();
    for (const item of option.items || []) {
      const desc = description(item);
      if (y + rowSpace(desc) > BOTTOM) { pageBreak(); header(true); }
      rightText(String(item.quantity ?? '—'), quantityX, y, 10, INK);
      rightText(amount(item.unitPence ?? null), unitX, y, 10, INK);
      rightText(amount(quotationLinePence(item)), right - 8, y, 11, NAVY, BOLD);
      for (const line of desc) {
        if (y + 17 > BOTTOM) { pageBreak(); header(true); }
        text(line, LEFT + 8, y, 11, INK);
        y += 15;
      }
      y += dense ? 3 : 6;
      rule(y);
      y += dense ? 6 : 9;
    }
    y += 11;
  }
  function nextStep() {
    const copy = options.length > 1
      ? 'Reply with your preferred option or any changes. We’ll be in touch to agree the date and final details.'
      : 'Reply to accept this quotation or ask for a change. We’ll be in touch to agree the date and final details.';
    const body = lines(copy, width - 156, 11);
    const h = 26 + body.length * 15;
    ensure(h);
    pdf.rect(LEFT, y, width, h).fill(SKY);
    text('How to accept', LEFT + 12, y + 13, 16, NAVY, DISPLAY);
    body.forEach((l, i) => text(l, LEFT + 143, y + 13 + i * 15, 11, INK));
    y += h;
  }
  try {
    cover();
    contacts();
    section('Bill to', [data.billingName, data.billingAddress].filter(Boolean).join('\n'));
    section('Work included', data.scope);
    options.forEach(table);
    section('Exclusions', data.exclusions);
    section('Terms', data.terms);
    section('Payment terms', data.paymentTerms);
    if (!draft) nextStep();
    const { start, count } = pdf.bufferedPageRange();
    for (let i = 0; i < count; i++) {
      pdf.switchToPage(start + i);
      rule(779, LEFT, right, NAVY);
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
