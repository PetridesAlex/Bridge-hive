import { timingSafeEqual } from 'node:crypto';

import { NextResponse } from 'next/server';

import {
  dispatchCommissionDocumentDelivery,
  documentEmailDispatchRefusalReason,
} from '@/lib/documents/delivery';
import { parseDocumentTaxLines } from '@/lib/documents/commission-documents';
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

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const refusal = documentEmailDispatchRefusalReason();
  if (refusal) {
    return NextResponse.json({ enabled: false, reason: refusal });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (supabaseUrl.includes('hfnymqjrbppculcofaag')) {
    return NextResponse.json({
      enabled: false,
      reason: 'production_issuance_blocked_pending_accounting_configuration',
    });
  }

  const admin = createServiceRoleClient() as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<Record<string, string>> | null; error: { message: string } | null }>;
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>;
        };
      };
      update: (values: Record<string, unknown>) => {
        eq: (column: string, value: string) => Promise<unknown>;
      };
    };
  };
  const { data: jobs, error } = await admin.rpc('claim_worker_commission_document_deliveries', {
    p_limit: 10,
  });
  if (error) {
    return NextResponse.json({ error: 'documents_unavailable' }, { status: 503 });
  }

  const results = [];
  for (const job of jobs ?? []) {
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

    const status = await dispatchCommissionDocumentDelivery(
      {
        id: job.id,
        invoiceId: job.invoice_id,
        kind: job.kind === 'payment_completed' ? 'payment_completed' : 'invoice_issued',
        recipientEmail: String(job.recipient_email),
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
        },
        receipt: receipt
          ? {
              receiptNumber: String(receipt.receipt_number),
              invoiceId: String(receipt.invoice_id),
              invoiceNumber: String(receipt.invoice_number),
              workerBillingName: String(snapshot.worker_billing_name),
              recipientEmail: String(job.recipient_email),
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

  return NextResponse.json({ enabled: true, claimed: results.length, results });
}
