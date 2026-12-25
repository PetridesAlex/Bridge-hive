jest.mock('server-only', () => ({}));

const sendResendEmail = jest.fn();
jest.mock('@/lib/email/resend', () => ({
  sendResendEmail: (...args: unknown[]) => sendResendEmail(...args),
}));

import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  COMMISSION_DOCUMENT_ISSUER,
  canAccessCommissionDocument,
  canCreatePaymentReceipt,
  type CommissionDocumentSnapshot,
} from '@bridge-hive/domain';

const repoRoot = path.join(__dirname, '../../../../');

import {
  buildCommissionInvoiceIssuedEmail,
  buildCommissionPaymentCompletedEmail,
} from '@/lib/documents/commission-emails';
import {
  commissionInvoicePdfLines,
  commissionReceiptPdfLines,
  renderCommissionInvoicePdf,
  renderCommissionReceiptPdf,
} from '@/lib/documents/commission-documents';
import {
  dispatchCommissionDocumentDelivery,
  documentEmailDispatchRefusalReason,
} from '@/lib/documents/delivery';

const snapshot: CommissionDocumentSnapshot = {
  invoiceId: '11111111-1111-4111-8111-111111111111',
  invoiceNumber: 'SAMPLE-001',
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

describe('commission document rendering and delivery', () => {
  const originalCron = process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON;
  const originalVercel = process.env.VERCEL_ENV;

  afterEach(() => {
    sendResendEmail.mockReset();
    if (originalCron === undefined) delete process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON;
    else process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON = originalCron;
    if (originalVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalVercel;
  });

  it('renders a printable invoice PDF from persisted totals without inventing VAT', async () => {
    const lines = commissionInvoicePdfLines(snapshot, { watermark: 'sample' })
      .map((line) => line.text)
      .join('\n');
    expect(lines).toContain('SAMPLE-001');
    expect(lines).toContain('60418646N');
    expect(lines).toContain('TIN: 60418646N');
    expect(lines).toContain('VAT number: not recorded');
    expect(lines).toContain('Αρχιεπισκόπου Μακαρίου Γ’ 237');
    expect(lines).toContain('TEST SYNTHETIC ACCOUNTING FIXTURE');
    expect(lines).not.toMatch(/VAT 19|zero-rated|exempt/i);
    expect(lines).toContain('SAMPLE');
    expect(lines).toContain('COMMISSION INVOICE');
    const pdf = Buffer.from(await renderCommissionInvoicePdf(snapshot, { watermark: 'sample' }));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(20_000);
  });

  it('renders EN and EL invoice and receipt emails without tracking pixels', () => {
    expect(
      buildCommissionInvoiceIssuedEmail({
        snapshot,
        locale: 'en',
        firstName: 'Example',
      }).text,
    ).toContain('TIN 60418646N');
    const invoiceEn = buildCommissionInvoiceIssuedEmail({
      snapshot,
      locale: 'en',
      firstName: 'Example',
    });
    const invoiceEl = buildCommissionInvoiceIssuedEmail({
      snapshot: { ...snapshot, collectionPolicy: 'charge_on_issue' },
      locale: 'el',
      firstName: 'Example',
    });
    const paid = buildCommissionInvoiceIssuedEmail({
      snapshot: { ...snapshot, status: 'paid' },
      locale: 'en',
      firstName: 'Example',
    });
    const receipt = buildCommissionPaymentCompletedEmail({
      snapshot: { ...snapshot, status: 'paid' },
      receipt: {
        receiptNumber: 'SAMPLE-R001',
        invoiceId: snapshot.invoiceId,
        invoiceNumber: snapshot.invoiceNumber,
        workerBillingName: snapshot.workerBillingName,
        recipientEmail: snapshot.billingEmail,
        amountMinor: 2720,
        currency: 'EUR',
        paidAt: '2026-12-21T13:00:00.000Z',
        cardBrand: 'visa',
        cardLast4: '4242',
        paymentReference: 'BH-abcdef',
        stripeReceiptUrl: null,
      },
      locale: 'en',
      firstName: 'Example',
    });

    expect(invoiceEn.html).toContain('https://bridgehive.app/brand/bridge-hive-logo-v2-180.png');
    expect(invoiceEn.subject).toBe('BridgeHive — Commission invoice SAMPLE-001');
    expect(invoiceEn.text).toContain('complete your payment');
    expect(invoiceEl.subject).toContain('Τιμολόγιο προμήθειας');
    expect(paid.text).toContain('No further payment is required');
    expect(paid.text).not.toContain('complete your payment');
    expect(receipt.subject).toBe('BridgeHive — Payment completed for SAMPLE-001');
    expect(receipt.html).not.toMatch(/pixel|analytics|utm_/i);
    expect(receipt.text).toContain('visa');
  });

  it('does not send a receipt email for an unsettled invoice and records provider failure without throwing', async () => {
    const marks: string[] = [];
    sendResendEmail.mockResolvedValue({ ok: false, error: 'Resend request failed' });

    await expect(
      dispatchCommissionDocumentDelivery(
        {
          id: 'job-1',
          invoiceId: snapshot.invoiceId,
          kind: 'payment_completed',
          recipientEmail: snapshot.billingEmail,
          locale: 'en',
          idempotencyKey: 'job-1',
          snapshot,
          receipt: null,
        },
        {
          markSent: async () => {
            marks.push('sent');
          },
          markFailed: async (_id, error) => {
            marks.push(error);
          },
        },
      ),
    ).resolves.toBe('failed');
    expect(marks[0]).toContain('receipt_requires_settled_invoice');
    expect(sendResendEmail).not.toHaveBeenCalled();

    await expect(
      dispatchCommissionDocumentDelivery(
        {
          id: 'job-2',
          invoiceId: snapshot.invoiceId,
          kind: 'invoice_issued',
          recipientEmail: snapshot.billingEmail,
          locale: 'en',
          idempotencyKey: 'job-2',
          snapshot,
          receipt: null,
        },
        {
          markSent: async () => {
            marks.push('sent');
          },
          markFailed: async (_id, error) => {
            marks.push(error);
          },
        },
      ),
    ).resolves.toBe('ambiguous');
    expect(marks).toContain('Resend request failed');
  });

  it('keeps document email dispatch off by default and isolated from preview', () => {
    delete process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON;
    delete process.env.VERCEL_ENV;
    expect(documentEmailDispatchRefusalReason()).toMatch(/not enabled/);
    process.env.VERCEL_ENV = 'preview';
    process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON = '1';
    expect(documentEmailDispatchRefusalReason()).toBe('preview_isolation');
  });

  it('keeps the deferred migration idempotent and uses verified issuer identity', async () => {
    const sql = readFileSync(
      path.join(
        repoRoot,
        'supabase/deferred_migrations/20261222120000_commission_invoice_documents.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('DEFERRED');
    expect(sql).toContain('invoice_issued:original');
    expect(sql).toContain('payment_completed:original');
    expect(sql).toContain('RECEIPT_REQUIRES_SETTLED_INVOICE');
    expect(sql).toContain('document_resend_requested');
    expect(sql).toContain('catch_up_worker_commission_documents');
    expect(sql).not.toContain('commission_auto_collect_enabled');
    expect(sql).toContain('unconfigured');
    const accountingSql = readFileSync(
      path.join(
        repoRoot,
        'supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql',
      ),
      'utf8',
    );
    expect(accountingSql).toContain("default 'unconfigured'");
    expect(accountingSql).toContain('Do not rewrite existing invoice, receipt, or document snapshot rows');
    expect(sql).toContain('Αρχιεπισκόπου Μακαρίου Γ’ 237');
    const receiptLines = commissionReceiptPdfLines(
      {
        receiptNumber: 'SAMPLE-R001',
        invoiceId: snapshot.invoiceId,
        invoiceNumber: snapshot.invoiceNumber,
        workerBillingName: snapshot.workerBillingName,
        recipientEmail: snapshot.billingEmail,
        amountMinor: 2720,
        currency: 'EUR',
        paidAt: '2026-12-21T13:00:00.000Z',
        cardBrand: 'visa',
        cardLast4: '3184',
        paymentReference: 'BH-abcdef',
        stripeReceiptUrl: null,
      },
      { snapshot },
    )
      .map((line) => line.text)
      .join('\n');
    expect(receiptLines).toContain('PAYMENT COMPLETED');
    expect(receiptLines).toContain('PAYMENT RECEIPT');
    expect(receiptLines).toContain(COMMISSION_DOCUMENT_ISSUER.legalName);
    expect(receiptLines).toContain('TIN: 60418646N');
    expect(receiptLines).not.toContain('client_secret');
    const receiptPdf = Buffer.from(
      await renderCommissionReceiptPdf(
        {
          receiptNumber: 'SAMPLE-R001',
          invoiceId: snapshot.invoiceId,
          invoiceNumber: snapshot.invoiceNumber,
          workerBillingName: snapshot.workerBillingName,
          recipientEmail: snapshot.billingEmail,
          amountMinor: 2720,
          currency: 'EUR',
          paidAt: '2026-12-21T13:00:00.000Z',
          cardBrand: 'visa',
          cardLast4: '3184',
          paymentReference: 'BH-abcdef',
          stripeReceiptUrl: null,
        },
        { snapshot },
      ),
    );
    expect(receiptPdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('covers settlement, access and duplicate original delivery rules', () => {
    expect(
      canCreatePaymentReceipt({
        invoiceStatus: 'paid',
        webhookSettled: true,
        amountMinor: 2720,
        currency: 'EUR',
        expectedAmountMinor: 2720,
        expectedCurrency: 'EUR',
      }),
    ).toBe(true);
    expect(
      canCreatePaymentReceipt({
        invoiceStatus: 'open',
        webhookSettled: false,
        amountMinor: 2720,
        currency: 'EUR',
        expectedAmountMinor: 2720,
        expectedCurrency: 'EUR',
      }),
    ).toBe(false);
    expect(
      canAccessCommissionDocument({
        requesterId: 'other-worker',
        ownerWorkerId: 'owner-worker',
        isFinanceAdmin: false,
      }),
    ).toBe(false);
  });
});
