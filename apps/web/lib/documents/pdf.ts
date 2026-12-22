/**
 * Premium A4 PDF writer for BridgeHive commission invoices and receipts.
 * Embeds Noto Sans for Greek registered-office wording and the official logo.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, PDFPage, degrees, rgb, type RGB } from 'pdf-lib';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const NAVY = rgb(0.043, 0.165, 0.263);
const NAVY_STRONG = rgb(0.027, 0.114, 0.188);
const TEAL = rgb(0.031, 0.498, 0.549);
const HONEY = rgb(0.878, 0.667, 0.094);
const CANVAS = rgb(0.961, 0.969, 0.973);
const BORDER = rgb(0.882, 0.906, 0.918);
const TEXT = rgb(0.063, 0.137, 0.192);
const MUTED = rgb(0.373, 0.435, 0.475);
const WHITE = rgb(1, 1, 1);
const SUCCESS = rgb(0.098, 0.529, 0.329);
const SUCCESS_SOFT = rgb(0.906, 0.965, 0.929);
const WARNING_SOFT = rgb(1, 0.961, 0.839);

export type CommissionPdfMeta = { label: string; value: string };
export type CommissionPdfParty = { label: string; lines: string[] };
export type CommissionPdfTotal = { label: string; value: string; emphasize?: boolean };

export type CommissionPdfLayout = {
  kind: 'invoice' | 'receipt';
  watermark?: string | null;
  kicker: string;
  titleEl: string;
  titleEn: string;
  documentNumber: string;
  issuerName: string;
  issuerLines: string[];
  meta: CommissionPdfMeta[];
  parties: CommissionPdfParty[];
  tableHeaders: string[];
  tableRows: string[][];
  tableAlignRight?: number[];
  tableColumnWeights?: number[];
  totals: CommissionPdfTotal[];
  notes: string[];
  paymentTitle: string;
  paymentLines: string[];
  stamp?: string | null;
  footer: string[];
};

function assetPath(relativeParts: string[]): string {
  const candidates = [
    path.join(process.cwd(), ...relativeParts),
    path.join(process.cwd(), 'apps/web', ...relativeParts),
    path.join(__dirname, ...relativeParts.slice(relativeParts[0] === 'lib' ? 2 : 0)),
  ];
  for (const candidate of candidates) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      // Try the next known location.
    }
  }
  throw new Error(`invoice_asset_missing:${relativeParts.join('/')}`);
}

function fontPath(fileName: string): string {
  return assetPath(['lib', 'documents', 'fonts', fileName]);
}

function logoPath(): string {
  return assetPath(['lib', 'documents', 'brand', 'bridge-hive-logo.png']);
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (!text) return [''];
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

function drawRight(
  page: PDFPage,
  text: string,
  right: number,
  y: number,
  size: number,
  font: PDFFont,
  color: RGB,
) {
  page.drawText(text, {
    x: right - font.widthOfTextAtSize(text, size),
    y,
    size,
    font,
    color,
  });
}

function drawWatermark(page: PDFPage, text: string, font: PDFFont) {
  page.drawText(text, {
    x: 78,
    y: 390,
    size: 18,
    font,
    color: rgb(0.75, 0.78, 0.81),
    rotate: degrees(32),
    opacity: 0.28,
  });
}

export async function renderCommissionPdfLayout(layout: CommissionPdfLayout): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(readFileSync(fontPath('NotoSans-Regular.ttf')), {
    subset: true,
  });
  const bold = await pdf.embedFont(readFileSync(fontPath('NotoSans-Bold.ttf')), {
    subset: true,
  });
  const logo = await pdf.embedPng(readFileSync(logoPath()));

  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, color: WHITE });
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 10, width: PAGE_WIDTH, height: 10, color: NAVY_STRONG });
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 14, width: PAGE_WIDTH, height: 4, color: HONEY });

  if (layout.watermark) {
    drawWatermark(page, layout.watermark, bold);
  }

  const logoSize = 54;
  const headerTop = PAGE_HEIGHT - 36;
  page.drawImage(logo, {
    x: MARGIN_X,
    y: headerTop - logoSize,
    width: logoSize,
    height: logoSize,
  });

  const brandX = MARGIN_X + logoSize + 12;
  page.drawText('BRIDGEHIVE', {
    x: brandX,
    y: headerTop - 16,
    size: 11,
    font: bold,
    color: TEAL,
  });
  page.drawText(layout.issuerName, {
    x: brandX,
    y: headerTop - 32,
    size: 9,
    font: bold,
    color: NAVY,
  });

  let issuerY = headerTop - 46;
  for (const line of layout.issuerLines) {
    page.drawText(line, {
      x: brandX,
      y: issuerY,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
    issuerY -= 10;
  }

  drawRight(page, layout.titleEl, PAGE_WIDTH - MARGIN_X, headerTop - 18, 18, bold, NAVY);
  drawRight(page, layout.titleEn, PAGE_WIDTH - MARGIN_X, headerTop - 34, 9, bold, TEAL);
  drawRight(page, layout.documentNumber, PAGE_WIDTH - MARGIN_X, headerTop - 50, 11, bold, TEXT);
  drawRight(page, layout.kicker, PAGE_WIDTH - MARGIN_X, headerTop - 64, 8, regular, MUTED);

  let y = Math.min(issuerY, headerTop - logoSize) - 18;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 8,
    width: CONTENT_WIDTH,
    height: 1,
    color: BORDER,
  });
  y -= 22;

  const metaGap = 8;
  const metaWidth = (CONTENT_WIDTH - metaGap * (layout.meta.length - 1)) / layout.meta.length;
  layout.meta.forEach((item, index) => {
    const x = MARGIN_X + index * (metaWidth + metaGap);
    page.drawRectangle({
      x,
      y: y - 36,
      width: metaWidth,
      height: 44,
      color: CANVAS,
      borderColor: BORDER,
      borderWidth: 0.6,
    });
    page.drawText(item.label, {
      x: x + 8,
      y: y - 6,
      size: 6.5,
      font: bold,
      color: TEAL,
    });
    const valueLines = wrapText(item.value, bold, 8.5, metaWidth - 16);
    page.drawText(valueLines[0] ?? '', {
      x: x + 8,
      y: y - 22,
      size: 8.5,
      font: bold,
      color: NAVY,
    });
  });
  y -= 56;

  const partyGap = 10;
  const partyWidth = (CONTENT_WIDTH - partyGap) / 2;
  const partyHeight = 78;
  layout.parties.slice(0, 2).forEach((party, index) => {
    const x = MARGIN_X + index * (partyWidth + partyGap);
    page.drawRectangle({
      x,
      y: y - partyHeight,
      width: partyWidth,
      height: partyHeight,
      color: WHITE,
      borderColor: BORDER,
      borderWidth: 0.8,
    });
    page.drawRectangle({
      x,
      y: y - 16,
      width: partyWidth,
      height: 16,
      color: NAVY,
    });
    page.drawText(party.label, {
      x: x + 8,
      y: y - 12,
      size: 7,
      font: bold,
      color: WHITE,
    });
    let lineY = y - 30;
    for (const line of party.lines.slice(0, 4)) {
      const wrapped = wrapText(line, regular, 8, partyWidth - 16);
      page.drawText(wrapped[0] ?? '', {
        x: x + 8,
        y: lineY,
        size: 8,
        font: regular,
        color: TEXT,
      });
      lineY -= 12;
    }
  });
  y -= partyHeight + 18;

  const colCount = layout.tableHeaders.length;
  const weights =
    layout.tableColumnWeights && layout.tableColumnWeights.length === colCount
      ? layout.tableColumnWeights
      : Array.from({ length: colCount }, () => 1);
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const colWidths = weights.map((weight) => (CONTENT_WIDTH * weight) / weightTotal);
  const colX = colWidths.map((_, index) =>
    MARGIN_X + colWidths.slice(0, index).reduce((sum, width) => sum + width, 0),
  );
  const headerHeight = 22;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - headerHeight,
    width: CONTENT_WIDTH,
    height: headerHeight,
    color: NAVY,
  });
  layout.tableHeaders.forEach((header, index) => {
    const x = colX[index] ?? MARGIN_X;
    const colWidth = colWidths[index] ?? CONTENT_WIDTH;
    const rightAligned = layout.tableAlignRight?.includes(index);
    if (rightAligned) {
      drawRight(page, header, x + colWidth - 8, y - 14, 7, bold, WHITE);
    } else {
      page.drawText(header, {
        x: x + 8,
        y: y - 14,
        size: 7,
        font: bold,
        color: WHITE,
      });
    }
  });
  y -= headerHeight;

  layout.tableRows.forEach((row, rowIndex) => {
    const wrappedCells = row.map((cell, index) =>
      wrapText(cell, regular, 8, (colWidths[index] ?? CONTENT_WIDTH) - 16),
    );
    const rowHeight = Math.max(28, ...wrappedCells.map((lines) => 12 + lines.length * 11));
    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowHeight,
      width: CONTENT_WIDTH,
      height: rowHeight,
      color: rowIndex % 2 === 0 ? WHITE : CANVAS,
      borderColor: BORDER,
      borderWidth: 0.5,
    });
    wrappedCells.forEach((lines, index) => {
      const x = colX[index] ?? MARGIN_X;
      const colWidth = colWidths[index] ?? CONTENT_WIDTH;
      const rightAligned = layout.tableAlignRight?.includes(index);
      lines.forEach((line, lineIndex) => {
        const textY = y - 16 - lineIndex * 11;
        if (rightAligned) {
          drawRight(page, line, x + colWidth - 8, textY, 8, regular, TEXT);
        } else {
          page.drawText(line, {
            x: x + 8,
            y: textY,
            size: 8,
            font: regular,
            color: TEXT,
          });
        }
      });
    });
    y -= rowHeight;
  });
  y -= 16;

  const totalsWidth = 230;
  const totalsX = PAGE_WIDTH - MARGIN_X - totalsWidth;
  layout.totals.forEach((total) => {
    const rowHeight = total.emphasize ? 26 : 18;
    if (total.emphasize) {
      page.drawRectangle({
        x: totalsX,
        y: y - rowHeight + 6,
        width: totalsWidth,
        height: rowHeight,
        color: NAVY,
      });
      page.drawText(total.label, {
        x: totalsX + 10,
        y: y - 10,
        size: 9,
        font: bold,
        color: WHITE,
      });
      drawRight(page, total.value, totalsX + totalsWidth - 10, y - 10, 11, bold, WHITE);
    } else {
      page.drawText(total.label, {
        x: totalsX + 10,
        y: y - 8,
        size: 8,
        font: regular,
        color: MUTED,
      });
      drawRight(page, total.value, totalsX + totalsWidth - 10, y - 8, 9, bold, NAVY);
    }
    y -= rowHeight;
  });
  y -= 10;

  for (const note of layout.notes) {
    const wrapped = wrapText(note, regular, 7.5, CONTENT_WIDTH);
    for (const line of wrapped) {
      page.drawText(line, {
        x: MARGIN_X,
        y,
        size: 7.5,
        font: regular,
        color: MUTED,
      });
      y -= 11;
    }
  }
  y -= 8;

  const paymentHeight = 78;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - paymentHeight,
    width: CONTENT_WIDTH,
    height: paymentHeight,
    color: layout.kind === 'receipt' ? SUCCESS_SOFT : WARNING_SOFT,
    borderColor: BORDER,
    borderWidth: 0.6,
  });
  page.drawText(layout.paymentTitle, {
    x: MARGIN_X + 12,
    y: y - 16,
    size: 8,
    font: bold,
    color: layout.kind === 'receipt' ? SUCCESS : NAVY,
  });
  let paymentY = y - 32;
  for (const line of layout.paymentLines.slice(0, 3)) {
    const wrapped = wrapText(line, regular, 8, CONTENT_WIDTH - 130);
    page.drawText(wrapped[0] ?? '', {
      x: MARGIN_X + 12,
      y: paymentY,
      size: 8,
      font: regular,
      color: TEXT,
    });
    paymentY -= 12;
  }
  if (layout.stamp) {
    const stampWidth = 92;
    const stampX = PAGE_WIDTH - MARGIN_X - stampWidth - 12;
    page.drawRectangle({
      x: stampX,
      y: y - 58,
      width: stampWidth,
      height: 28,
      borderColor: layout.kind === 'receipt' ? SUCCESS : NAVY,
      borderWidth: 1.4,
    });
    const stampSize = 10;
    const stampTextWidth = bold.widthOfTextAtSize(layout.stamp, stampSize);
    page.drawText(layout.stamp, {
      x: stampX + (stampWidth - stampTextWidth) / 2,
      y: y - 48,
      size: stampSize,
      font: bold,
      color: layout.kind === 'receipt' ? SUCCESS : NAVY,
    });
  }

  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_WIDTH,
    height: 42,
    color: NAVY_STRONG,
  });
  page.drawRectangle({
    x: 0,
    y: 42,
    width: PAGE_WIDTH,
    height: 3,
    color: HONEY,
  });
  layout.footer.slice(0, 2).forEach((line, index) => {
    page.drawText(line, {
      x: MARGIN_X,
      y: 24 - index * 11,
      size: 7.5,
      font: regular,
      color: WHITE,
    });
  });

  return pdf.save();
}

/** @deprecated Use renderCommissionPdfLayout. Kept for isolated text-line experiments. */
export async function renderSimplePdf(
  lines: Array<{ text: string; bold?: boolean; size?: number }>,
): Promise<Uint8Array> {
  return renderCommissionPdfLayout({
    kind: 'invoice',
    kicker: 'BridgeHive',
    titleEl: 'ΤΙΜΟΛΟΓΙΟ',
    titleEn: 'COMMISSION INVOICE',
    documentNumber: lines[0]?.text ?? 'BridgeHive',
    issuerName: 'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
    issuerLines: lines.slice(1, 4).map((line) => line.text),
    meta: [],
    parties: [],
    tableHeaders: ['Description'],
    tableRows: lines.map((line) => [line.text]),
    totals: [],
    notes: [],
    paymentTitle: 'Details',
    paymentLines: [],
    footer: ['BridgeHive'],
  });
}
