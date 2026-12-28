import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

import { COMMISSION_DOCUMENT_ISSUER, type CommissionDocumentSnapshot } from '@bridge-hive/domain';

import {
  buildCommissionInvoiceIssuedEmail,
  buildCommissionPaymentCompletedEmail,
} from '@/lib/documents/commission-emails';
import {
  renderCommissionInvoicePdf,
  renderCommissionReceiptPdf,
} from '@/lib/documents/commission-documents';

const outDir = path.join(__dirname, '../../../../docs/_deferred/commission-document-previews');

function sampleSnapshot(overrides: Partial<CommissionDocumentSnapshot> = {}): CommissionDocumentSnapshot {
  return {
    invoiceId: '00000000-0000-4000-8000-000000000001',
    invoiceNumber: 'SAMPLE-001',
    issuedAt: '2026-12-21T12:00:00.000Z',
    dueAt: '2026-12-31T12:00:00.000Z',
    currency: 'EUR',
    grossAmountMinor: 2941,
    approvedMinutes: 60,
    rateMinor: 2941,
    commissionRateBps: 1700,
    commissionAmountMinor: 500,
    status: 'open',
    paidAt: null,
    collectionPolicy: 'manual',
    workerBillingName: 'Example Worker',
    billingEmail: 'worker@example.com',
    timesheetId: 'sample-timesheet',
    assignmentId: 'sample-assignment',
    shiftTitle: 'Sample approved shift',
    organizationName: 'Sample organization',
    issuerLegalName: 'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
    issuerAddress: COMMISSION_DOCUMENT_ISSUER.address,
    issuerRegistration: 'HE 498387',
    issuerTin: '60418646N',
    issuerVatNumber: null,
    taxConfigurationStatus: 'unconfigured',
    taxLines: [],
    ...overrides,
  };
}

describe('commission document previews', () => {
  it('writes sample and optional Test previews without sending email', async () => {
    mkdirSync(outDir, { recursive: true });
    const sample = sampleSnapshot();
    writeFileSync(
      path.join(outDir, 'sample-invoice.pdf'),
      await renderCommissionInvoicePdf(sample, { watermark: 'sample' }),
    );
    writeFileSync(
      path.join(outDir, 'sample-receipt.pdf'),
      await renderCommissionReceiptPdf(
        {
          receiptNumber: 'SAMPLE-R001',
          invoiceId: sample.invoiceId,
          invoiceNumber: sample.invoiceNumber,
          workerBillingName: sample.workerBillingName,
          recipientEmail: sample.billingEmail,
          amountMinor: sample.commissionAmountMinor,
          currency: 'EUR',
          paidAt: '2026-12-21T13:00:00.000Z',
          cardBrand: null,
          cardLast4: null,
          paymentReference: 'Use verified settlement values',
          stripeReceiptUrl: null,
        },
        { watermark: 'sample', snapshot: sample },
      ),
    );
    const sampleInvoiceEmail = buildCommissionInvoiceIssuedEmail({
      snapshot: sample,
      locale: 'en',
      firstName: 'Example',
    });
    const sampleReceiptEmail = buildCommissionPaymentCompletedEmail({
      snapshot: { ...sample, status: 'paid' },
      receipt: {
        receiptNumber: 'SAMPLE-R001',
        invoiceId: sample.invoiceId,
        invoiceNumber: sample.invoiceNumber,
        workerBillingName: sample.workerBillingName,
        recipientEmail: sample.billingEmail,
        amountMinor: 500,
        currency: 'EUR',
        paidAt: '2026-12-21T13:00:00.000Z',
        cardBrand: null,
        cardLast4: null,
        paymentReference: 'Use verified settlement values',
        stripeReceiptUrl: null,
      },
      locale: 'el',
      firstName: 'Example',
    });
    writeFileSync(path.join(outDir, 'sample-invoice-email.html'), sampleInvoiceEmail.html);
    writeFileSync(path.join(outDir, 'sample-receipt-email-el.html'), sampleReceiptEmail.html);

    const fixturePath = '/tmp/commission-preview-invoices.json';
    if (existsSync(fixturePath)) {
      const fixtures = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
        unpaid: CommissionDocumentSnapshot;
        paid: CommissionDocumentSnapshot & {
          receiptNumber: string;
          paidAt: string;
          paymentReference: string;
          cardBrand: string | null;
          cardLast4: string | null;
        };
      };
      expect(fixtures.unpaid.status).not.toBe('paid');
      const stampIssuer = <T extends CommissionDocumentSnapshot>(row: T): T => ({
        ...row,
        issuerLegalName: COMMISSION_DOCUMENT_ISSUER.legalName,
        issuerAddress: COMMISSION_DOCUMENT_ISSUER.address,
        issuerRegistration: COMMISSION_DOCUMENT_ISSUER.registrationNumber,
        issuerTin: COMMISSION_DOCUMENT_ISSUER.tin,
        issuerVatNumber: COMMISSION_DOCUMENT_ISSUER.vatNumber,
        taxConfigurationStatus: 'unconfigured',
        taxLines: [],
      });
      fixtures.unpaid = stampIssuer(fixtures.unpaid);
      fixtures.paid = stampIssuer(fixtures.paid);
      const unpaidPdf = await renderCommissionInvoicePdf(fixtures.unpaid, { watermark: 'test' });
      const paidPdf = await renderCommissionInvoicePdf(fixtures.paid, { watermark: 'test' });
      const paidReceiptPdf = await renderCommissionReceiptPdf(
        {
          receiptNumber: fixtures.paid.receiptNumber,
          invoiceId: fixtures.paid.invoiceId,
          invoiceNumber: fixtures.paid.invoiceNumber,
          workerBillingName: fixtures.paid.workerBillingName,
          recipientEmail: fixtures.paid.billingEmail,
          amountMinor: fixtures.paid.commissionAmountMinor,
          currency: fixtures.paid.currency,
          paidAt: fixtures.paid.paidAt,
          cardBrand: fixtures.paid.cardBrand,
          cardLast4: fixtures.paid.cardLast4,
          paymentReference: fixtures.paid.paymentReference,
          stripeReceiptUrl: null,
        },
        { watermark: 'test', snapshot: fixtures.paid },
      );
      const unpaidEmail = buildCommissionInvoiceIssuedEmail({
        snapshot: fixtures.unpaid,
        locale: 'en',
        firstName: fixtures.unpaid.workerBillingName.split(/\s+/)[0] || 'Worker',
      });
      expect(Buffer.from(unpaidPdf).subarray(0, 5).toString()).toBe('%PDF-');
      expect(Buffer.from(paidPdf).subarray(0, 5).toString()).toBe('%PDF-');
      expect(Buffer.from(paidReceiptPdf).subarray(0, 5).toString()).toBe('%PDF-');
      expect(unpaidEmail.text).not.toContain('This invoice has been paid');
      expect(fixtures.paid.taxConfigurationStatus).toBe('unconfigured');
      expect(fixtures.unpaid.taxConfigurationStatus).toBe('unconfigured');
    }

    const nonRegistered = sampleSnapshot({
      invoiceNumber: 'SAMPLE-NR-001',
      taxConfigurationStatus: 'non_registered_approved',
      issuerVatNumber: null,
      commissionNetMinor: 500,
      commissionVatMinor: 0,
    });
    writeFileSync(
      path.join(outDir, 'sample-non-registered-invoice.pdf'),
      await renderCommissionInvoicePdf(nonRegistered),
    );
    writeFileSync(
      path.join(outDir, 'sample-non-registered-invoice-email-el.html'),
      buildCommissionInvoiceIssuedEmail({
        snapshot: nonRegistered,
        locale: 'el',
        firstName: 'Example',
      }).html,
    );

    expect(readFileSync(path.join(outDir, 'sample-invoice.pdf')).subarray(0, 5).toString()).toBe('%PDF-');
    expect(
      readFileSync(path.join(outDir, 'sample-non-registered-invoice.pdf')).subarray(0, 5).toString(),
    ).toBe('%PDF-');
  });
});
