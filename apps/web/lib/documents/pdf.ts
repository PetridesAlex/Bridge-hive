/**
 * A4 PDF writer for commission invoices and receipts.
 * Embeds Noto Sans so the verified Greek registered-office wording can print.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const LEFT = 48;
const MAX_WIDTH = PAGE_WIDTH - LEFT * 2;

function fontPath(fileName: string): string {
  const candidates = [
    path.join(process.cwd(), 'lib/documents/fonts', fileName),
    path.join(process.cwd(), 'apps/web/lib/documents/fonts', fileName),
    path.join(__dirname, 'fonts', fileName),
  ];
  for (const candidate of candidates) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      // Try the next known location.
    }
  }
  throw new Error(`invoice_font_missing:${fileName}`);
}

function wrapLine(
  text: string,
  widthOf: (value: string) => number,
): string[] {
  if (widthOf(text) <= MAX_WIDTH) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (widthOf(next) <= MAX_WIDTH) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

export async function renderSimplePdf(
  lines: Array<{ text: string; bold?: boolean; size?: number }>,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(readFileSync(fontPath('NotoSans-Regular.ttf')), {
    subset: true,
  });
  const bold = await pdf.embedFont(readFileSync(fontPath('NotoSans-Bold.ttf')), {
    subset: true,
  });

  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - 56;

  for (const line of lines) {
    const size = line.size ?? 10;
    const font = line.bold ? bold : regular;
    const wrapped = wrapLine(line.text, (value) => font.widthOfTextAtSize(value, size));
    for (const part of wrapped) {
      if (y < 48) {
        page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        y = PAGE_HEIGHT - 56;
      }
      page.drawText(part, {
        x: LEFT,
        y,
        size,
        font,
        color: rgb(0.06, 0.14, 0.19),
      });
      y -= size + 6;
    }
  }

  return pdf.save();
}
