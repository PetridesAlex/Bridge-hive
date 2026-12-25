import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import type { CommissionDocumentSnapshot, CommissionReceiptRecord } from '@bridge-hive/domain';

import {
  parseDocumentTaxLines,
  renderCommissionInvoicePdf,
  renderCommissionReceiptPdf,
} from '@/lib/documents/commission-documents';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getSupabaseEnv } from '@/lib/supabase/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function schemaMissing(message: string | undefined): boolean {
  return /does not exist|schema cache|Could not find/i.test(message ?? '');
}

export async function GET(
  request: Request,
  context: { params: Promise<{ invoiceId: string; kind: string }> },
) {
  const { invoiceId, kind } = await context.params;
  if (kind !== 'invoice' && kind !== 'receipt') {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { url, anonKey } = getSupabaseEnv();
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: header } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const admin = createServiceRoleClient() as unknown as {
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
        };
      };
    };
  };
  const { data: invoice, error: invoiceError } = await admin
    .from('worker_commission_invoices')
    .select('id, worker_id, status, invoice_number')
    .eq('id', invoiceId)
    .maybeSingle();

  if (invoiceError || !invoice) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const isOwner = invoice.worker_id === userData.user.id;
  const invoiceStatus = String(invoice.status ?? '');
  const invoiceNumber = String(invoice.invoice_number ?? 'invoice');
  let isFinance = false;
  if (!isOwner) {
    const { data: finance } = await userClient.rpc('is_platform_admin', {
      p_required_role: 'platform_finance',
    });
    isFinance = finance === true;
  }
  if (!isOwner && !isFinance) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const { data: snapshot, error: snapshotError } = await admin
    .from('worker_commission_document_snapshots')
    .select('*')
    .eq('invoice_id', invoiceId)
    .maybeSingle();

  if (snapshotError && schemaMissing(snapshotError.message)) {
    return NextResponse.json({ error: 'documents_unavailable' }, { status: 503 });
  }
  if (!snapshot) {
    return NextResponse.json({ error: 'document_not_ready' }, { status: 404 });
  }

  const mapped: CommissionDocumentSnapshot = {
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
    status: invoiceStatus,
    paidAt: null,
    collectionPolicy: null,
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
  };

  let pdf: Uint8Array;
  let filename: string;
  if (kind === 'invoice') {
    pdf = await renderCommissionInvoicePdf(mapped);
    filename = `${invoiceNumber}.pdf`;
  } else {
    if (invoiceStatus !== 'paid') {
      return NextResponse.json({ error: 'receipt_requires_settled_invoice' }, { status: 409 });
    }
    const { data: receipt, error: receiptError } = await admin
      .from('worker_commission_payment_receipts')
      .select('*')
      .eq('invoice_id', invoiceId)
      .maybeSingle();
    if (receiptError && schemaMissing(receiptError.message)) {
      return NextResponse.json({ error: 'documents_unavailable' }, { status: 503 });
    }
    if (!receipt) {
      return NextResponse.json({ error: 'receipt_not_ready' }, { status: 404 });
    }
    const record: CommissionReceiptRecord = {
      receiptNumber: String(receipt.receipt_number),
      invoiceId,
      invoiceNumber: String(receipt.invoice_number),
      workerBillingName: String(snapshot.worker_billing_name),
      recipientEmail: String(receipt.recipient_email_at_settlement ?? snapshot.billing_email),
      amountMinor: Number(receipt.amount_minor),
      currency: String(receipt.currency),
      paidAt: String(receipt.paid_at),
      cardBrand: receipt.card_brand ? String(receipt.card_brand) : null,
      cardLast4: receipt.card_last4 ? String(receipt.card_last4) : null,
      paymentReference: String(receipt.customer_payment_reference),
      stripeReceiptUrl: receipt.stripe_receipt_url ? String(receipt.stripe_receipt_url) : null,
    };
    pdf = await renderCommissionReceiptPdf(record, { snapshot: mapped });
    filename = `${String(receipt.receipt_number)}.pdf`;
  }

  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
