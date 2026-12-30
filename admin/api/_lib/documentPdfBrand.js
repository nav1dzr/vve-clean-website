import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The admin app deploys independently. Use the same bundled Bricolage typeface
// for document wordmarks and keep the file URL visible to Vercel's tracer.
const fontUrl = new URL('./assets/BricolageGrotesque.ttf', import.meta.url);
const brandFont = fontUrl.protocol === 'file:' ? readFileSync(fontUrl)
  : readFileSync(join(process.cwd(), 'api', '_lib', 'assets', 'BricolageGrotesque.ttf'));

export function drawPdfBrand(doc, x, top) {
  doc.registerFont('VVEBrand', brandFont);
  const blue = '#1268d9';
  doc.font('VVEBrand').fontSize(33);
  const markWidth = doc.widthOfString('vve', { characterSpacing: -3 });
  doc.save().transform(1, 0, -0.14, 1, top * 0.14, 0);
  doc.fillColor(blue).text('vve', x, top, { characterSpacing: -3, lineBreak: false });
  doc.restore();
  doc.font('Helvetica-Bold').fontSize(7.5);
  const spacing = (markWidth - doc.widthOfString('CLEAN')) / 4;
  doc.fillColor(blue).text('CLEAN', x, top + 35, { characterSpacing: spacing, lineBreak: false });
  doc.moveTo(x + markWidth + 18, top + 2).lineTo(x + markWidth + 18, top + 45)
    .lineWidth(1.5).strokeColor('#dce5ed').stroke();
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#102d49');
  for (const [i, label] of ['CLEANING &', 'PROPERTY', 'SERVICES'].entries()) {
    doc.text(label, x + markWidth + 30, top + 3 + i * 14, { lineBreak: false });
  }
}

export function plainPdfText(value) {
  return Array.from(String(value ?? '')).filter(char => char.charCodeAt(0) >= 32 || '\n\r\t'.includes(char)).join('').replace(/\r\n?/g, '\n');
}

export function wrapPdfLines(doc, value, width) {
  const lines = [];
  for (const paragraph of plainPdfText(value).split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      if (line && doc.widthOfString(line + ' ' + word) > width) { lines.push(line); line = ''; }
      if (doc.widthOfString(word) <= width) { line += (line ? ' ' : '') + word; continue; }
      for (const char of word) {
        if (line && doc.widthOfString(line + char) > width) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}
