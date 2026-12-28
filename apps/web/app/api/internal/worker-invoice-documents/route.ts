import { timingSafeEqual } from 'node:crypto';

import { NextResponse } from 'next/server';

import {
  dispatchCommissionDocumentDelivery,
  documentEmailDispatchRefusalReason,
} from '@/lib/documents/delivery';
import { parseDocumentTaxLines } from '@/lib/documents/commission-documents';
import {
  applyRecipientOverride,
  commissionAccountingConfigFromRow,
  isBridgeHiveProductionSupabaseUrl,
  parseDispatchInvoiceId,
  resolveDocumentDispatchScope,
} from '@/lib/documents/targeted-dispatch';
import { createServiceRoleClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secrets = [
    process.env.WORKER_PUSH_DISPATCH_SECRET,
    process.env.CRON_SECRET,
  ].filter((value): value is string => typeof value === 'string' && value.length >= 16);
  if (secrets.length === 0) return false;
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  return secrets.some((secret) => {
    const expected = Buffer.from(`Bearer ${secret}`);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  });
}

type DeliveryRow = Record<string, string>;

type QueryResult = {
  data: DeliveryRow[] | Record<string, unknown> | null;
  error: { message: string } | null;
};

type FilterBuilder = Promise<QueryResult> & {
  eq: (column: string, value: string) => FilterBuilder;
  in: (column: string, values: string[]) => FilterBuilder;
  lt: (column: string, value: number) => FilterBuilder;
  neq: (column: string, value: string) => FilterBuilder;
  select: (columns: string) => FilterBuilder;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>;
};

type AdminClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: DeliveryRow[] | null; error: { message: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => FilterBuilder;
    update: (values: Record<string, unknown>) => FilterBuilder;
  };
};

async function claimTargetedDeliveries(
  admin: AdminClient,
  invoiceId: string,
): Promise<{ data: DeliveryRow[] | null; error: { message: string } | null }> {
  const pending = await admin
    .from('worker_commission_document_deliveries')
    .select('*')
    .eq('invoice_id', invoiceId)
    .in('status', ['pending', 'failed'])
    .lt('attempt_count', 8)
    .neq('recipient_email', 'missing-verified-email');
  if (pending.error) {
    return { data: null, error: pending.error };
  }
  const pendingRows = Array.isArray(pending.data) ? pending.data : [];
  if (pendingRows.length === 0) return { data: [], error: null };

  const claimed: DeliveryRow[] = [];
  for (const row of pendingRows) {
    const nextAttempt = Number(row.attempt_count ?? 0) + 1;
    const updated = await admin
      .from('worker_commission_document_deliveries')
      .update({
        status: 'sending',
        attempt_count: nextAttempt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', String(row.id))
      .in('status', ['pending', 'failed'])
      .select('*');
    if (updated.error) {
      return { data: null, error: updated.error };
    }
    if (Array.isArray(updated.data)) claimed.push(...updated.data);
  }
  return { data: claimed, error: null };
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const refusal = documentEmailDispatchRefusalReason();
  if (refusal) {
    return NextResponse.json({ enabled: false, reason: refusal });
  }

  const url = new URL(request.url);
  const body = (await request.json().catch(() => ({}))) as { invoiceId?: unknown };
  const invoiceId =
    parseDispatchInvoiceId(body.invoiceId) ??
    parseDispatchInvoiceId(url.searchParams.get('invoiceId'));
  const admin = createServiceRoleClient() as unknown as AdminClient;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  let accountingConfig = null;
  if (isBridgeHiveProductionSupabaseUrl(supabaseUrl)) {
    const { data: accountingRow } = await admin
      .from('commission_accounting_config')
      .select('status, vat_number, vat_rate_bps, vat_effective_date')
      .maybeSingle();
    accountingConfig = commissionAccountingConfigFromRow(accountingRow);
  }
  const scope = resolveDocumentDispatchScope({
    supabaseUrl,
    invoiceId,
    overrideTo: process.env.WORKER_INVOICE_DOCUMENT_EMAIL_OVERRIDE_TO,
    targetInvoiceId: process.env.WORKER_INVOICE_DOCUMENT_EMAIL_TARGET_INVOICE_ID,
    accountingConfig,
  });
  if (!scope.ok) {
    return NextResponse.json(
      { enabled: false, reason: scope.error },
      { status: scope.status },
    );
  }

  const claimed =
    scope.mode === 'targeted'
      ? await claimTargetedDeliveries(admin, scope.invoiceId)
      : await admin.rpc('claim_worker_commission_document_deliveries', {
          p_limit: 10,
        });
  if (claimed.error) {
    return NextResponse.json({ error: 'documents_unavailable' }, { status: 503 });
  }

  const results = [];
  for (const job of claimed.data ?? []) {
    if (scope.mode === 'targeted' && job.invoice_id !== scope.invoiceId) {
      results.push({ id: job.id, status: 'skipped_invoice_mismatch' });
      continue;
    }
    const { data: snapshot } = await admin
      .from('worker_commission_document_snapshots')
      .select('*')
      .eq('invoice_id', job.invoice_id)
      .maybeSingle();
    const { data: invoice } = await admin
      .from('worker_commission_invoices')
      .select('status, collection_policy, paid_at')
      .eq('id', job.invoice_id)
      .maybeSingle();
    const { data: receipt } = await admin
      .from('worker_commission_payment_receipts')
      .select('*')
      .eq('invoice_id', job.invoice_id)
      .maybeSingle();

    if (!snapshot || !invoice) {
      await admin
        .from('worker_commission_document_deliveries')
        .update({ status: 'failed', last_error: 'snapshot_missing', updated_at: new Date().toISOString() })
        .eq('id', job.id);
      results.push({ id: job.id, status: 'failed' });
      continue;
    }

    const recipientEmail = applyRecipientOverride(
      String(job.recipient_email),
      scope.mode === 'targeted' ? scope.recipientOverride : null,
    );

    const status = await dispatchCommissionDocumentDelivery(
      {
        id: job.id,
        invoiceId: job.invoice_id,
        kind: job.kind === 'payment_completed' ? 'payment_completed' : 'invoice_issued',
        recipientEmail,
        locale: job.locale === 'el' ? 'el' : 'en',
        idempotencyKey: String(job.idempotency_key),
        snapshot: {
          invoiceId: String(snapshot.invoice_id),
          invoiceNumber: String(snapshot.invoice_number),
          issuedAt: String(snapshot.issued_at),
          dueAt: String(snapshot.due_at),
          currency: String(snapshot.currency),
          grossAmountMinor: Number(snapshot.gross_amount_minor),
          approvedMinutes: Number(snapshot.approved_minutes),
          rateMinor: Number(snapshot.rate_minor),
          commissionRateBps: Number(snapshot.commission_rate_bps),
          commissionAmountMinor: Number(snapshot.commission_amount_minor),
          status: String(invoice.status),
          paidAt: invoice.paid_at ? String(invoice.paid_at) : null,
          collectionPolicy:
            invoice.collection_policy === 'charge_on_issue' ? 'charge_on_issue' : 'manual',
          workerBillingName: String(snapshot.worker_billing_name),
          billingEmail: String(snapshot.billing_email),
          timesheetId: String(snapshot.timesheet_id),
          assignmentId: String(snapshot.assignment_id),
          shiftTitle: snapshot.shift_title ? String(snapshot.shift_title) : null,
          organizationName: snapshot.organization_name ? String(snapshot.organization_name) : null,
          issuerLegalName: String(snapshot.issuer_legal_name),
          issuerAddress: String(snapshot.issuer_address),
          issuerRegistration: String(snapshot.issuer_registration),
          issuerTin: String(snapshot.issuer_tin),
          issuerVatNumber: snapshot.issuer_vat_number ? String(snapshot.issuer_vat_number) : null,
          taxConfigurationStatus: String(snapshot.tax_configuration_status),
          taxLines: parseDocumentTaxLines(snapshot.tax_lines),
          taxRateBps: snapshot.tax_rate_bps == null ? null : Number(snapshot.tax_rate_bps),
          taxEffectiveDate: snapshot.tax_effective_date ? String(snapshot.tax_effective_date) : null,
          commissionNetMinor:
            snapshot.commission_net_minor == null ? null : Number(snapshot.commission_net_minor),
          commissionVatMinor:
            snapshot.commission_vat_minor == null ? null : Number(snapshot.commission_vat_minor),
        },
        receipt: receipt
          ? {
              receiptNumber: String(receipt.receipt_number),
              invoiceId: String(receipt.invoice_id),
              invoiceNumber: String(receipt.invoice_number),
              workerBillingName: String(snapshot.worker_billing_name),
              recipientEmail,
              amountMinor: Number(receipt.amount_minor),
              currency: String(receipt.currency),
              paidAt: String(receipt.paid_at),
              cardBrand: receipt.card_brand ? String(receipt.card_brand) : null,
              cardLast4: receipt.card_last4 ? String(receipt.card_last4) : null,
              paymentReference: String(receipt.customer_payment_reference),
              stripeReceiptUrl: receipt.stripe_receipt_url ? String(receipt.stripe_receipt_url) : null,
            }
          : null,
      },
      {
        markSent: async (id, providerReference) => {
          await admin
            .from('worker_commission_document_deliveries')
            .update({
              status: 'sent',
              provider_reference: providerReference,
              sent_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              last_error: null,
            })
            .eq('id', id);
        },
        markFailed: async (id, lastError, ambiguous) => {
          await admin
            .from('worker_commission_document_deliveries')
            .update({
              status: ambiguous ? 'ambiguous' : 'failed',
              last_error: lastError,
              updated_at: new Date().toISOString(),
            })
            .eq('id', id);
        },
      },
    );
    results.push({ id: job.id, status });
  }

  return NextResponse.json({
    enabled: true,
    claimed: results.length,
    targetedInvoiceId: scope.mode === 'targeted' ? scope.invoiceId : null,
    recipientOverride: scope.mode === 'targeted' ? scope.recipientOverride : null,
    results,
  });
}
