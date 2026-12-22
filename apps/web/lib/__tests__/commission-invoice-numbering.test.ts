jest.mock('server-only', () => ({}));

import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  COMMISSION_DOCUMENT_ISSUER,
  type CommissionDocumentSnapshot,
  type CommissionReceiptRecord,
} from '@bridge-hive/domain';

import {
  buildCommissionInvoiceIssuedEmail,
  buildCommissionPaymentCompletedEmail,
} from '@/lib/documents/commission-emails';
import {
  commissionInvoicePdfLines,
  commissionReceiptPdfLines,
} from '@/lib/documents/commission-documents';

const repoRoot = path.join(__dirname, '../../../../');

function source(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function snapshot(invoiceNumber: string): CommissionDocumentSnapshot {
  return {
    invoiceId: '11111111-1111-4111-8111-111111111111',
    invoiceNumber,
    issuedAt: '2026-12-21T12:00:00.000Z',
    dueAt: '2026-12-31T12:00:00.000Z',
    currency: 'EUR',
    grossAmountMinor: 16000,
    approvedMinutes: 480,
    rateMinor: 2000,
    commissionRateBps: 1700,
    commissionAmountMinor: 2720,
    status: 'open',
    paidAt: null,
    collectionPolicy: 'manual',
    workerBillingName: 'Example Worker',
    billingEmail: 'worker@example.com',
    timesheetId: 'ts-1',
    assignmentId: 'as-1',
    shiftTitle: 'Approved shift',
    organizationName: 'Example Org',
    issuerLegalName: 'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
    issuerAddress: COMMISSION_DOCUMENT_ISSUER.address,
    issuerRegistration: 'HE 498387',
    issuerTin: '60418646N',
    issuerVatNumber: null,
    taxConfigurationStatus: 'unconfigured',
    taxLines: [],
  };
}

function receipt(invoiceNumber: string): CommissionReceiptRecord {
  return {
    receiptNumber: 'WCR-2026-000001',
    invoiceId: '11111111-1111-4111-8111-111111111111',
    invoiceNumber,
    workerBillingName: 'Example Worker',
    recipientEmail: 'worker@example.com',
    amountMinor: 2720,
    currency: 'EUR',
    paidAt: '2026-12-21T13:00:00.000Z',
    cardBrand: 'visa',
    cardLast4: '3184',
    paymentReference: 'BH-abcdef',
    stripeReceiptUrl: null,
  };
}

describe('commission invoice numbering', () => {
  const migration = source(
    'supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql',
  );
  const rollback = source(
    'supabase/deferred_migrations/20261222223000_commission_invoice_numbering.rollback.sql',
  );

  it('allocates BH-INV and TEST-BH-INV series atomically without MAX()+1', () => {
    expect(migration).toContain("('production', 'BH-INV-', 1000)");
    expect(migration).toContain("('test', 'TEST-BH-INV-', 1000)");
    expect(migration).toContain('update public.worker_invoice_number_series');
    expect(migration).toContain('returning prefix, next_value - 1');
    expect(migration).not.toMatch(/max\s*\(\s*invoice_number/i);
    expect(migration).toContain('allocate_worker_invoice_number(v_series)');
    expect(migration).toContain("allocate_worker_invoice_number('test')");
    expect(migration).toContain('live_series_key');
    expect(migration).toContain('on conflict (timesheet_id) do nothing');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).not.toContain("'WCI-' ||");
    expect(migration).not.toContain("'DEMO-INV");
    expect(migration).toContain('Receipt numbering (WCR-...) is unchanged');
  });

  it('does not allocate a number from payment attempt or settlement paths', () => {
    const paymentSheet = source('supabase/functions/create-worker-invoice-payment-sheet/index.ts');
    const checkout = source('supabase/functions/create-worker-invoice-checkout/index.ts');
    const collect = source('supabase/functions/collect-worker-invoice-commission/index.ts');
    for (const file of [paymentSheet, checkout, collect]) {
      expect(file).not.toContain('next_worker_invoice_number');
      expect(file).not.toContain('allocate_worker_invoice_number');
      expect(file).toContain('bridge_hive_invoice_number: invoice.invoice_number');
    }
    expect(source('supabase/migrations/018_worker_commission_billing.sql')).toContain(
      'public.next_worker_invoice_number()',
    );
  });

  it('keeps historical WCI and staging references searchable', () => {
    const search = source('supabase/migrations/018_worker_commission_billing.sql');
    expect(search).toContain("i.invoice_number ilike '%' || v_search || '%'");
    expect(search).not.toContain("invoice_number like 'WCI-%'");
    expect(rollback).toContain("WCI-' || to_char");
  });

  it('renders the stored reference on invoices, receipts and emails', () => {
    for (const invoiceNumber of [
      'BH-INV-1000',
      'TEST-BH-INV-1000',
      'WCI-2026-000002',
      'STG-AC-1797510085358',
    ]) {
      const invoiceLines = commissionInvoicePdfLines(snapshot(invoiceNumber))
        .map((line) => line.text)
        .join('\n');
      expect(invoiceLines).toContain(`Invoice ${invoiceNumber}`);

      const receiptLines = commissionReceiptPdfLines(receipt(invoiceNumber), {
        snapshot: snapshot(invoiceNumber),
      })
        .map((line) => line.text)
        .join('\n');
      expect(receiptLines).toContain(`Invoice reference: ${invoiceNumber}`);
      expect(receiptLines).toContain('WCR-2026-000001');

      const issued = buildCommissionInvoiceIssuedEmail({
        snapshot: snapshot(invoiceNumber),
        locale: 'en',
        firstName: 'Example',
      });
      expect(issued.subject).toContain(invoiceNumber);
      expect(issued.text).toContain(invoiceNumber);

      const paid = buildCommissionPaymentCompletedEmail({
        snapshot: { ...snapshot(invoiceNumber), status: 'paid', paidAt: '2026-12-21T13:00:00.000Z' },
        receipt: receipt(invoiceNumber),
        locale: 'en',
        firstName: 'Example',
      });
      expect(paid.subject).toContain(invoiceNumber);
      expect(paid.text).toContain(invoiceNumber);
      expect(paid.text).toContain('WCR-2026-000001');
    }
  });
});
