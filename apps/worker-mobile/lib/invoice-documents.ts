import { supabase } from '@/lib/supabase';

export type InvoiceDocumentStatus = {
  billingEmail: string | null;
  receiptAvailable: boolean;
  receiptNumber: string | null;
  invoiceDelivery: string | null;
  receiptDelivery: string | null;
  unavailable: boolean;
};

function latestStatus(
  deliveries: { kind?: string; purpose?: string; status?: string }[],
  kind: string,
): string | null {
  const match = [...deliveries].reverse().find((row) => row.kind === kind);
  return match?.status ?? null;
}

export async function getMyInvoiceDocumentStatus(
  invoiceId: string,
): Promise<InvoiceDocumentStatus> {
  const { data, error } = await supabase.rpc(
    'get_my_commission_invoice_documents' as never,
    { p_invoice_id: invoiceId } as never,
  );

  if (error) {
    if (/does not exist|Could not find|schema cache/i.test(error.message)) {
      return {
        billingEmail: null,
        receiptAvailable: false,
        receiptNumber: null,
        invoiceDelivery: null,
        receiptDelivery: null,
        unavailable: true,
      };
    }
    return {
      billingEmail: null,
      receiptAvailable: false,
      receiptNumber: null,
      invoiceDelivery: null,
      receiptDelivery: null,
      unavailable: true,
    };
  }

  const payload = data as {
    billing_email?: string | null;
    receipt_available?: boolean;
    receipt_number?: string | null;
    deliveries?: { kind?: string; status?: string }[];
  } | null;

  return {
    billingEmail: payload?.billing_email ?? null,
    receiptAvailable: Boolean(payload?.receipt_available),
    receiptNumber: payload?.receipt_number ?? null,
    invoiceDelivery: latestStatus(payload?.deliveries ?? [], 'invoice_issued'),
    receiptDelivery: latestStatus(payload?.deliveries ?? [], 'payment_completed'),
    unavailable: false,
  };
}

export function commissionDocumentUrl(invoiceId: string, kind: 'invoice' | 'receipt'): string {
  const origin = (process.env.EXPO_PUBLIC_WEB_APP_URL ?? 'https://bridgehive.app').replace(/\/$/, '');
  return `${origin}/api/worker/commission-documents/${encodeURIComponent(invoiceId)}/${kind}`;
}

export async function downloadMyCommissionDocument(
  invoiceId: string,
  kind: 'invoice' | 'receipt',
): Promise<{ uri: string | null; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { uri: null, error: 'Sign in to open this document.' };

  const FileSystem = await import('expo-file-system/legacy');
  const target = `${FileSystem.cacheDirectory ?? ''}${kind}-${invoiceId}.pdf`;
  const result = await FileSystem.downloadAsync(commissionDocumentUrl(invoiceId, kind), target, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (result.status !== 200) {
    return { uri: null, error: 'This document is not available yet.' };
  }
  return { uri: result.uri };
}
