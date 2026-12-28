import {
  isBridgeHiveTestSupabaseUrl,
  parseDispatchInvoiceId,
} from '@/lib/documents/targeted-dispatch';

export type AutoCollectScope =
  | { ok: true; mode: 'queue' }
  | { ok: true; mode: 'targeted'; invoiceId: string }
  | { ok: false; status: number; error: string };

export function resolveAutoCollectScope(input: {
  supabaseUrl: string;
  invoiceId: string | null;
}): AutoCollectScope {
  const invoiceId = parseDispatchInvoiceId(input.invoiceId ?? '');
  const testTarget = isBridgeHiveTestSupabaseUrl(input.supabaseUrl.trim());

  if (testTarget && !invoiceId) {
    return { ok: false, status: 400, error: 'targeted_invoice_required' };
  }

  if (!invoiceId) {
    return { ok: true, mode: 'queue' };
  }

  return { ok: true, mode: 'targeted', invoiceId };
}

export function claimedJobMatchesInvoice(
  jobInvoiceId: string | null | undefined,
  invoiceId: string,
): boolean {
  return jobInvoiceId === invoiceId;
}
