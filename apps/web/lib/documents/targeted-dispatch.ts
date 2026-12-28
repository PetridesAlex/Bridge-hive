import {
  COMMISSION_LIVE_ACCOUNTING_CONFIG,
  commissionAccountingReadiness,
  isCommissionAccountingStatus,
  type CommissionAccountingConfig,
} from '@bridge-hive/domain';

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

export function commissionAccountingConfigFromRow(row: {
  status?: unknown;
  vat_number?: unknown;
  vat_rate_bps?: unknown;
  vat_effective_date?: unknown;
} | null): CommissionAccountingConfig | null {
  if (!row || !isCommissionAccountingStatus(typeof row.status === 'string' ? row.status : null)) {
    return null;
  }
  const vatRate =
    row.vat_rate_bps == null || row.vat_rate_bps === ''
      ? null
      : Number(row.vat_rate_bps);
  return {
    status: row.status as CommissionAccountingConfig['status'],
    vatNumber: typeof row.vat_number === 'string' && row.vat_number.trim() ? row.vat_number : null,
    vatRateBps: Number.isFinite(vatRate) ? vatRate : null,
    vatEffectiveDate:
      typeof row.vat_effective_date === 'string' && row.vat_effective_date.trim()
        ? row.vat_effective_date
        : null,
  };
}

export function productionDocumentDispatchAccountingPreflight(input: {
  sourceConfig?: CommissionAccountingConfig;
  databaseConfig?: CommissionAccountingConfig | null;
}): { ok: true } | { ok: false; status: 403; error: string } {
  const source = input.sourceConfig ?? COMMISSION_LIVE_ACCOUNTING_CONFIG;
  const database = input.databaseConfig ?? null;
  if (!database) {
    return {
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    };
  }
  const sourceReady = commissionAccountingReadiness(source);
  const databaseReady = commissionAccountingReadiness(database);
  const configsMatch =
    source.status === database.status &&
    source.vatNumber === database.vatNumber &&
    source.vatRateBps === database.vatRateBps &&
    source.vatEffectiveDate === database.vatEffectiveDate;
  if (!sourceReady.ready || !databaseReady.ready || !configsMatch) {
    return {
      ok: false,
      status: 403,
      error: 'production_issuance_blocked_pending_accounting_configuration',
    };
  }
  return { ok: true };
}

export function resolveDocumentDispatchScope(input: {
  supabaseUrl: string;
  invoiceId: string | null;
  overrideTo?: string | null;
  targetInvoiceId?: string | null;
  accountingConfig?: CommissionAccountingConfig | null;
}): DocumentDispatchScope {
  const supabaseUrl = input.supabaseUrl.trim();
  if (isBridgeHiveProductionSupabaseUrl(supabaseUrl)) {
    const accounting = productionDocumentDispatchAccountingPreflight({
      databaseConfig: input.accountingConfig ?? null,
    });
    if (!accounting.ok) {
      return accounting;
    }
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
