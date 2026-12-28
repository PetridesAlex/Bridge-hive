jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('@/lib/app-review-demo-pdf', () => ({
  writeAppReviewDemoPdf: jest.fn(),
}));

jest.mock('@/lib/invoice-documents', () => ({
  downloadMyCommissionDocument: jest.fn(),
}));

import { readFileSync } from 'node:fs';
import path from 'node:path';

import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { writeAppReviewDemoPdf } from '@/lib/app-review-demo-pdf';
import { downloadMyCommissionDocument } from '@/lib/invoice-documents';

import {
  ANDROID_FLAG_GRANT_READ_URI_PERMISSION,
  ANDROID_VIEW_ACTION,
  EXPO_PRINT_INCOMPLETE_CODE,
  EXPO_PRINT_INCOMPLETE_MESSAGE,
  INVOICE_PDF_MIME,
  invoicePdfFilename,
  isInvoicePrintCancellation,
  prepareInvoicePdfFile,
  printInvoicePdf,
  shareInvoicePdf,
  viewInvoicePdf,
} from '@/lib/invoice-pdf-actions';

const root = path.join(__dirname, '../../../..');
const PDF_BASE64 = Buffer.from('%PDF-1.4 demo').toString('base64');
const messages = {
  missingFile: 'missing',
  invalidPdf: 'invalid',
  viewerUnavailable: 'viewer',
  shareUnavailable: 'share',
  printFallback: 'fallback',
  actionFailed: 'failed',
};

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

describe('invoice PDF actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: true, size: 128 });
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(PDF_BASE64);
    (writeAppReviewDemoPdf as jest.Mock).mockResolvedValue({
      uri: 'file:///cache/invoice-demo-abc.pdf',
    });
    (downloadMyCommissionDocument as jest.Mock).mockResolvedValue({
      uri: 'file:///cache/invoice-abc.pdf',
    });
  });

  it('names invoice and receipt PDFs from document numbers', () => {
    expect(invoicePdfFilename('invoice', 'DEMO-INV-001')).toBe('DEMO-INV-001.pdf');
    expect(invoicePdfFilename('receipt', 'DEMO-INV-001', 'DEMO-RCP-001')).toBe(
      'DEMO-RCP-001.pdf',
    );
    expect(invoicePdfFilename('invoice', 'BH-INV-1000')).toBe('BH-INV-1000.pdf');
    expect(invoicePdfFilename('invoice', 'TEST-BH-INV-1000')).toBe('TEST-BH-INV-1000.pdf');
    expect(invoicePdfFilename('invoice', 'WCI-2026-000002')).toBe('WCI-2026-000002.pdf');
    expect(invoicePdfFilename('receipt', 'BH-INV-1000', 'WCR-2026-000001')).toBe(
      'WCR-2026-000001.pdf',
    );
  });

  it('rewrites a cached source PDF to a named application/pdf file', async () => {
    const prepared = await prepareInvoicePdfFile({
      kind: 'invoice',
      invoiceId: 'abc',
      invoiceNumber: 'DEMO-INV-001',
      demo: true,
    });
    expect(writeAppReviewDemoPdf).toHaveBeenCalledWith('invoice', 'abc', 'DEMO-INV-001');
    expect(downloadMyCommissionDocument).not.toHaveBeenCalled();
    expect(FileSystem.copyAsync).toHaveBeenCalledWith({
      from: 'file:///cache/invoice-demo-abc.pdf',
      to: 'file:///cache/DEMO-INV-001.pdf',
    });
    expect(prepared.file).toEqual({
      uri: 'file:///cache/DEMO-INV-001.pdf',
      filename: 'DEMO-INV-001.pdf',
    });
  });

  it('keeps private real-document downloads on the authenticated path', async () => {
    await prepareInvoicePdfFile({
      kind: 'receipt',
      invoiceId: 'real-id',
      invoiceNumber: 'BH-1001',
      receiptNumber: 'RCP-1001',
      demo: false,
    });
    expect(downloadMyCommissionDocument).toHaveBeenCalledWith('real-id', 'receipt');
    expect(writeAppReviewDemoPdf).not.toHaveBeenCalled();
  });

  it('opens Android PDFs through a content URI with read permission', async () => {
    const result = await viewInvoicePdf(
      { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
      messages,
    );
    expect(result.error).toBeUndefined();
    expect(FileSystem.getContentUriAsync).toHaveBeenCalledWith(
      'file:///cache/DEMO-INV-001.pdf',
    );
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalledWith(ANDROID_VIEW_ACTION, {
      data: 'content://com.bridgehive.worker.FileSystemFileProvider/cache/DEMO-INV-001.pdf',
      flags: ANDROID_FLAG_GRANT_READ_URI_PERMISSION,
      type: INVOICE_PDF_MIME,
    });
  });

  it('shares the PDF file with application/pdf and the prepared filename', async () => {
    const result = await shareInvoicePdf(
      { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
      messages,
    );
    expect(result.error).toBeUndefined();
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/DEMO-INV-001.pdf', {
      mimeType: 'application/pdf',
      dialogTitle: 'DEMO-INV-001.pdf',
      UTI: 'com.adobe.pdf',
    });
  });

  it('prints the PDF file and falls back to the viewer when print fails', async () => {
    const printed = await printInvoicePdf(
      { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
      messages,
    );
    expect(printed).toEqual({});
    expect(Print.printAsync).toHaveBeenCalledWith({
      uri: 'file:///cache/DEMO-INV-001.pdf',
    });

    (Print.printAsync as jest.Mock).mockRejectedValueOnce(new Error('no printer'));
    const fallback = await printInvoicePdf(
      { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
      messages,
    );
    expect(fallback.notice).toBe('fallback');
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalled();
  });

  it('treats only the confirmed expo-print incomplete error as cancellation', () => {
    const cancelled = Object.assign(new Error(EXPO_PRINT_INCOMPLETE_MESSAGE), {
      code: EXPO_PRINT_INCOMPLETE_CODE,
    });
    expect(isInvoicePrintCancellation(cancelled)).toBe(true);
    expect(isInvoicePrintCancellation(new Error(EXPO_PRINT_INCOMPLETE_MESSAGE))).toBe(true);
    expect(isInvoicePrintCancellation(new Error('no printer'))).toBe(false);
    expect(isInvoicePrintCancellation(new Error('cancelled'))).toBe(false);
    expect(
      isInvoicePrintCancellation(
        Object.assign(new Error('Printing job encountered an error: offline'), {
          code: 'ERR_PRINTING_JOB_FAILED',
        }),
      ),
    ).toBe(false);
  });

  it('stays quiet when invoice or receipt printing is cancelled', async () => {
    const cancelled = Object.assign(new Error(EXPO_PRINT_INCOMPLETE_MESSAGE), {
      code: EXPO_PRINT_INCOMPLETE_CODE,
    });
    (Print.printAsync as jest.Mock).mockRejectedValueOnce(cancelled);
    await expect(
      printInvoicePdf(
        { uri: 'file:///cache/TEST-BH-INV-1006.pdf', filename: 'TEST-BH-INV-1006.pdf' },
        messages,
      ),
    ).resolves.toEqual({});
    expect(IntentLauncher.startActivityAsync).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();

    (Print.printAsync as jest.Mock).mockRejectedValueOnce(cancelled);
    await expect(
      printInvoicePdf(
        { uri: 'file:///cache/WCR-2026-000003.pdf', filename: 'WCR-2026-000003.pdf' },
        messages,
      ),
    ).resolves.toEqual({});
    expect(IntentLauncher.startActivityAsync).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('does not treat every rejected print promise as cancellation', async () => {
    (Print.printAsync as jest.Mock).mockRejectedValueOnce(new Error('cancelled'));
    const fallback = await printInvoicePdf(
      { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
      messages,
    );
    expect(fallback).toEqual({ notice: 'fallback' });
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalled();
  });

  it('clears document loading after print cancel, failure, or a thrown action', () => {
    const invoice = source('apps/worker-mobile/app/(tabs)/invoices/[id].tsx');
    expect(invoice).toContain('} finally {\n      setDocumentBusy(false);\n    }');
    expect(invoice).toContain("openDocument('invoice', 'print')");
    expect(invoice).toContain("openDocument('receipt', 'print')");
    expect(invoice).toContain("if (result.notice) {\n        setDocumentError(result.notice);");
  });

  it('reports missing viewers and unavailable sharing instead of failing silently', async () => {
    (IntentLauncher.startActivityAsync as jest.Mock).mockRejectedValueOnce(
      new Error('ActivityNotFound'),
    );
    await expect(
      viewInvoicePdf(
        { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
        messages,
      ),
    ).resolves.toEqual({ error: 'viewer' });

    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await expect(
      shareInvoicePdf(
        { uri: 'file:///cache/DEMO-INV-001.pdf', filename: 'DEMO-INV-001.pdf' },
        messages,
      ),
    ).resolves.toEqual({ error: 'share' });
  });

  it('wires invoice and receipt actions to the PDF helpers and keeps demo labels', () => {
    const invoice = source('apps/worker-mobile/app/(tabs)/invoices/[id].tsx');
    expect(invoice).toContain("openDocument('invoice', 'view')");
    expect(invoice).toContain("openDocument('invoice', 'share')");
    expect(invoice).toContain("openDocument('invoice', 'print')");
    expect(invoice).toContain("openDocument('receipt', 'view')");
    expect(invoice).toContain("openDocument('receipt', 'share')");
    expect(invoice).toContain("openDocument('receipt', 'print')");
    expect(invoice).not.toContain('Share.share');
    expect(invoice).not.toContain('Linking.openURL(result.uri)');
    expect(invoice).toContain('APP REVIEW DEMO — NOT A REAL INVOICE');
    expect(invoice).toContain('Demonstration PDF only');
    expect(source('apps/worker-mobile/package.json')).toContain('expo-sharing');
    expect(source('apps/worker-mobile/package.json')).toContain('expo-print');
    expect(source('apps/worker-mobile/plugins/withPdfDocumentQueries.js')).toContain(
      'application/pdf',
    );
  });
});
