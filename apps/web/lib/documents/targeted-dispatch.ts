export const BRIDGE_HIVE_TEST_PROJECT_REF = 'egtpiprwqgmkogthkmew';
export const BRIDGE_HIVE_PRODUCTION_PROJECT_REF = 'hfnymqjrbppculcofaag';
export const APPROVED_TEST_DOCUMENT_MAILBOX = 'petridesalexeu@gmail.com';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type DocumentDispatchScope =
  | { ok: true; mode: 'queue' }
  | {
      ok: true;
      mode: 'targeted';
      invoiceId: string;
      recipientOverride: string | null;
    }
  | { ok: false; status: number; error: string };

export function isBridgeHiveTestSupabaseUrl(url: string): boolean {
  return url.includes(BRIDGE_HIVE_TEST_PROJECT_REF);
}

export function isBridgeHiveProductionSupabaseUrl(url: string): boolean {
  return url.includes(BRIDGE_HIVE_PRODUCTION_PROJECT_REF);
}

export function parseDispatchInvoiceId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export function resolveDocumentDispatchScope(input: {
  supabaseUrl: string;
  invoiceId: string | null;
  overrideTo?: string | null;
  targetInvoiceId?: string | null;
}): DocumentDispatchScope {
  const supabaseUrl = input.supabaseUrl.trim();
  if (isBridgeHiveProductionSupabaseUrl(supabaseUrl)) {
    return {
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    };
  }

  const invoiceId = input.invoiceId;
  const overrideTo = input.overrideTo?.trim() || '';
  const targetInvoiceId = parseDispatchInvoiceId(input.targetInvoiceId ?? '');
  const testTarget = isBridgeHiveTestSupabaseUrl(supabaseUrl);

  if (testTarget && !invoiceId) {
    return { ok: false, status: 400, error: 'targeted_invoice_required' };
  }

  if (!invoiceId) {
    if (overrideTo || input.targetInvoiceId) {
      return { ok: false, status: 400, error: 'targeted_invoice_required' };
    }
    return { ok: true, mode: 'queue' };
  }

  if (overrideTo) {
    if (!testTarget) {
      return { ok: false, status: 403, error: 'recipient_override_test_only' };
    }
    if (overrideTo.toLowerCase() !== APPROVED_TEST_DOCUMENT_MAILBOX) {
      return { ok: false, status: 403, error: 'recipient_override_not_approved' };
    }
    if (!targetInvoiceId || targetInvoiceId !== invoiceId) {
      return { ok: false, status: 403, error: 'recipient_override_invoice_mismatch' };
    }
    return {
      ok: true,
      mode: 'targeted',
      invoiceId,
      recipientOverride: APPROVED_TEST_DOCUMENT_MAILBOX,
    };
  }

  return {
    ok: true,
    mode: 'targeted',
    invoiceId,
    recipientOverride: null,
  };
}

export function applyRecipientOverride(
  recipientEmail: string,
  override: string | null,
): string {
  return override ?? recipientEmail;
}
