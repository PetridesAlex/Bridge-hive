import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { writeAppReviewDemoPdf } from '@/lib/app-review-demo-pdf';
import { downloadMyCommissionDocument } from '@/lib/invoice-documents';

export const INVOICE_PDF_MIME = 'application/pdf';
export const ANDROID_FLAG_GRANT_READ_URI_PERMISSION = 1;
export const ANDROID_VIEW_ACTION = 'android.intent.action.VIEW';

export type InvoicePdfKind = 'invoice' | 'receipt';
export type InvoicePdfAction = 'view' | 'share' | 'print';

export type InvoicePdfMessages = {
  missingFile: string;
  invalidPdf: string;
  viewerUnavailable: string;
  shareUnavailable: string;
  printFallback: string;
  actionFailed: string;
};

export type PreparedInvoicePdf = {
  uri: string;
  filename: string;
};

const PDF_HEADER = '%PDF';

export function sanitizeInvoicePdfFilename(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'document';
}

export function invoicePdfFilename(
  kind: InvoicePdfKind,
  invoiceNumber: string,
  receiptNumber?: string | null,
): string {
  if (kind === 'receipt') {
    const receipt = sanitizeInvoicePdfFilename(
      receiptNumber?.trim() || `${invoiceNumber}-receipt`,
    );
    return `${receipt}.pdf`;
  }
  return `${sanitizeInvoicePdfFilename(invoiceNumber)}.pdf`;
}

function cachePath(filename: string): string {
  return `${FileSystem.cacheDirectory ?? ''}${filename}`;
}

function decodeBase64Prefix(value: string): string {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, '');
  let output = '';
  for (let i = 0; i < clean.length && output.length < 8; i += 4) {
    const a = alphabet.indexOf(clean[i] ?? 'A');
    const b = alphabet.indexOf(clean[i + 1] ?? 'A');
    const c = alphabet.indexOf(clean[i + 2] ?? 'A');
    const d = alphabet.indexOf(clean[i + 3] ?? 'A');
    const chunk = (a << 18) | (b << 12) | ((c & 63) << 6) | (d & 63);
    output += String.fromCharCode((chunk >> 16) & 255);
    if (clean[i + 2] && clean[i + 2] !== '=') {
      output += String.fromCharCode((chunk >> 8) & 255);
    }
    if (clean[i + 3] && clean[i + 3] !== '=') {
      output += String.fromCharCode(chunk & 255);
    }
  }
  return output;
}

export async function isReadablePdfFile(uri: string): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || ('size' in info && typeof info.size === 'number' && info.size < 8)) {
      return false;
    }
    const prefix = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      length: 8,
      position: 0,
    });
    return decodeBase64Prefix(prefix).startsWith(PDF_HEADER);
  } catch {
    return false;
  }
}

async function copyToNamedCacheFile(sourceUri: string, filename: string): Promise<string> {
  const target = cachePath(filename);
  if (sourceUri === target) return target;
  const existing = await FileSystem.getInfoAsync(target);
  if (existing.exists) {
    await FileSystem.deleteAsync(target, { idempotent: true });
  }
  await FileSystem.copyAsync({ from: sourceUri, to: target });
  return target;
}

export async function prepareInvoicePdfFile(input: {
  kind: InvoicePdfKind;
  invoiceId: string;
  invoiceNumber: string;
  receiptNumber?: string | null;
  demo: boolean;
}): Promise<{ file: PreparedInvoicePdf | null; error?: string }> {
  const filename = invoicePdfFilename(input.kind, input.invoiceNumber, input.receiptNumber);
  const source = input.demo
    ? await writeAppReviewDemoPdf(input.kind, input.invoiceId, input.invoiceNumber)
    : await downloadMyCommissionDocument(input.invoiceId, input.kind);

  if (!source.uri) {
    return { file: null, error: source.error };
  }

  try {
    const namedUri = await copyToNamedCacheFile(source.uri, filename);
    if (!(await isReadablePdfFile(namedUri))) {
      return { file: null, error: 'The prepared file is not a readable PDF.' };
    }
    return { file: { uri: namedUri, filename } };
  } catch {
    if (await isReadablePdfFile(source.uri)) {
      return { file: { uri: source.uri, filename } };
    }
    return { file: null, error: 'This PDF could not be prepared.' };
  }
}

async function androidContentUri(fileUri: string): Promise<string> {
  const contentUri = await FileSystem.getContentUriAsync(fileUri);
  if (!contentUri.startsWith('content://')) {
    throw new Error('Android content URI unavailable');
  }
  return contentUri;
}

export async function viewInvoicePdf(
  file: PreparedInvoicePdf,
  messages: InvoicePdfMessages,
): Promise<{ error?: string }> {
  try {
    if (!(await isReadablePdfFile(file.uri))) {
      return { error: messages.invalidPdf };
    }
    if (Platform.OS === 'android') {
      const contentUri = await androidContentUri(file.uri);
      await IntentLauncher.startActivityAsync(ANDROID_VIEW_ACTION, {
        data: contentUri,
        flags: ANDROID_FLAG_GRANT_READ_URI_PERMISSION,
        type: INVOICE_PDF_MIME,
      });
      return {};
    }
    const canOpen = await Linking.canOpenURL(file.uri);
    if (!canOpen && Platform.OS !== 'web') {
      return { error: messages.viewerUnavailable };
    }
    await Linking.openURL(file.uri);
    return {};
  } catch {
    return { error: messages.viewerUnavailable };
  }
}

export async function shareInvoicePdf(
  file: PreparedInvoicePdf,
  messages: InvoicePdfMessages,
): Promise<{ error?: string }> {
  try {
    if (!(await isReadablePdfFile(file.uri))) {
      return { error: messages.invalidPdf };
    }
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      return { error: messages.shareUnavailable };
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: INVOICE_PDF_MIME,
      dialogTitle: file.filename,
      UTI: 'com.adobe.pdf',
    });
    return {};
  } catch {
    return { error: messages.shareUnavailable };
  }
}

/** Confirmed expo-print 15.0.8 iOS cancellation from UIPrintInteractionController. */
export const EXPO_PRINT_INCOMPLETE_CODE = 'ERR_PRINT_INCOMPLETE';
export const EXPO_PRINT_INCOMPLETE_MESSAGE = 'Printing did not complete';

function printErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  return String((error as { code?: unknown }).code ?? '');
}

function printErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return typeof error === 'string' ? error : '';
}

export function isInvoicePrintCancellation(error: unknown): boolean {
  return (
    printErrorCode(error) === EXPO_PRINT_INCOMPLETE_CODE ||
    printErrorMessage(error).includes(EXPO_PRINT_INCOMPLETE_MESSAGE)
  );
}

export async function printInvoicePdf(
  file: PreparedInvoicePdf,
  messages: InvoicePdfMessages,
): Promise<{ error?: string; notice?: string }> {
  try {
    if (!(await isReadablePdfFile(file.uri))) {
      return { error: messages.invalidPdf };
    }
    await Print.printAsync({ uri: file.uri });
    return {};
  } catch (error) {
    if (isInvoicePrintCancellation(error)) {
      return {};
    }
    const fallback = await viewInvoicePdf(file, messages);
    if (fallback.error) {
      return { error: messages.actionFailed };
    }
    return { notice: messages.printFallback };
  }
}

export async function runInvoicePdfAction(
  action: InvoicePdfAction,
  file: PreparedInvoicePdf,
  messages: InvoicePdfMessages,
): Promise<{ error?: string; notice?: string }> {
  if (action === 'share') return shareInvoicePdf(file, messages);
  if (action === 'print') return printInvoicePdf(file, messages);
  return viewInvoicePdf(file, messages);
}
