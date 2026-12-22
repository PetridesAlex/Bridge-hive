function pdfEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildSimplePdf(lines: string[]): string {
  const content = [
    'BT',
    '/F1 12 Tf',
    '50 780 Td',
    '16 TL',
    ...lines.map((line, index) =>
      index === 0 ? `(${pdfEscape(line)}) Tj` : `T* (${pdfEscape(line)}) Tj`,
    ),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let offset = 9;
  const xref = ['0000000000 65535 f '];
  let body = '%PDF-1.4\n';
  for (const object of objects) {
    xref.push(`${String(offset).padStart(10, '0')} 00000 n `);
    body += object;
    offset += object.length;
  }
  const xrefStart = body.length;
  body += `xref\n0 6\n${xref.join('\n')}\n`;
  body += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return body;
}

export function buildAppReviewDemoPdf(kind: 'invoice' | 'receipt', invoiceNumber: string): string {
  const heading =
    kind === 'receipt'
      ? 'DEMONSTRATION PAYMENT RECEIPT'
      : 'DEMONSTRATION COMMISSION INVOICE';
  return buildSimplePdf([
    'BRIDGEHIVE APP REVIEW DEMO',
    heading,
    'NOT A REAL INVOICE OR RECEIPT',
    `Document: ${invoiceNumber}`,
    'Issuer: demonstration sample only',
    'No live commission, tax, or payment is recorded.',
    'This file cannot settle a real BridgeHive invoice.',
    kind === 'receipt'
      ? 'Demonstration payment completed with no card and no charge.'
      : 'Demonstration invoice for Google Play review only.',
  ]);
}

export async function writeAppReviewDemoPdf(
  kind: 'invoice' | 'receipt',
  invoiceId: string,
  invoiceNumber: string,
): Promise<{ uri: string | null; error?: string }> {
  try {
    const FileSystem = await import('expo-file-system/legacy');
    const target = `${FileSystem.cacheDirectory ?? ''}${kind}-demo-${invoiceId}.pdf`;
    await FileSystem.writeAsStringAsync(target, buildAppReviewDemoPdf(kind, invoiceNumber));
    return { uri: target };
  } catch {
    return { uri: null, error: 'Demonstration document could not be prepared.' };
  }
}
