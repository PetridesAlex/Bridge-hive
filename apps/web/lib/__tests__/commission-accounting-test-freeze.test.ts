import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  COMMISSION_LIVE_ACCOUNTING_CONFIG,
  commissionAccountingReadiness,
  productionDocumentIssuanceBlockers,
  splitVatInclusiveTotal,
  type CommissionDocumentSnapshot,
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

function frozenTestSnapshot(
  overrides: Partial<CommissionDocumentSnapshot>,
): CommissionDocumentSnapshot {
  return {
    invoiceId: '4d657798-0713-4926-9256-35e659cd12a8',
    invoiceNumber: 'STG-AC-OK-1797510113633',
    issuedAt: '2026-12-17T12:21:55.486061Z',
    dueAt: '2026-12-27T12:21:55.486061Z',
    currency: 'EUR',
    grossAmountMinor: 16000,
    approvedMinutes: 480,
    rateMinor: 2000,
    commissionRateBps: 1700,
    commissionAmountMinor: 2720,
    status: 'void',
    paidAt: null,
    collectionPolicy: 'manual',
    workerBillingName: 'Staging AutoCollect',
    billingEmail: 'staging+autocoll.1797510076171@bridgehive.test',
    timesheetId: 'b28651e9-067a-426d-86ef-76b0ed9e8fcf',
    assignmentId: '3b4871bd-9ed6-42e9-8c00-479ce225abc4',
    shiftTitle: null,
    organizationName: 'Staging AutoCollect Org',
    issuerLegalName: 'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
    issuerAddress:
      'Αρχιεπισκόπου Μακαρίου Γ’ 237, DIANA HOUSE, 5ος όροφος, Διαμ./Γραφείο 518, 3105 Λεμεσός, Κύπρος',
    issuerRegistration: 'HE 498387',
    issuerTin: '60418646N',
    issuerVatNumber: null,
    taxConfigurationStatus: 'non_registered_approved',
    taxLines: [],
    taxRateBps: null,
    taxEffectiveDate: null,
    commissionNetMinor: 2720,
    commissionVatMinor: 0,
    ...overrides,
  };
}

describe('Bridge-Hive-Test accounting freeze wording', () => {
  it('keeps unknown and pending blocked and does not treat Test fixtures as independent tax verification', () => {
    expect(COMMISSION_LIVE_ACCOUNTING_CONFIG.status).toBe('non_registered_approved');
    expect(productionDocumentIssuanceBlockers()).toEqual([]);
    expect(
      productionDocumentIssuanceBlockers({
        taxConfigurationStatus: 'unconfigured',
        vatNumber: null,
      }),
    ).toContain('live_tax_treatment_unconfigured');
    expect(
      commissionAccountingReadiness({
        status: 'unconfigured',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      }).ready,
    ).toBe(false);
    expect(
      commissionAccountingReadiness({
        status: 'registration_pending',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      }).blockers,
    ).toContain('live_tax_registration_pending');
  });

  it('renders the frozen Test non-registered snapshot with matching EN/EL amounts and wording', () => {
    const row = frozenTestSnapshot({});
    const invoiceLines = commissionInvoicePdfLines(row).map((line) => line.text).join('\n');
    const receiptLines = commissionReceiptPdfLines(
      {
        receiptNumber: 'TEST-ONLY-R-NR',
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        workerBillingName: row.workerBillingName,
        recipientEmail: row.billingEmail,
        amountMinor: row.commissionAmountMinor,
        currency: row.currency,
        paidAt: '2026-12-17T13:00:00.000Z',
        cardBrand: null,
        cardLast4: null,
        paymentReference: 'BH-testnr',
        stripeReceiptUrl: null,
      },
      { snapshot: row },
    )
      .map((line) => line.text)
      .join('\n');
    const invoiceEn = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'en',
      firstName: 'Staging',
    });
    const invoiceEl = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'el',
      firstName: 'Staging',
    });
    const receiptEn = buildCommissionPaymentCompletedEmail({
      snapshot: { ...row, status: 'paid' },
      receipt: {
        receiptNumber: 'TEST-ONLY-R-NR',
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        workerBillingName: row.workerBillingName,
        recipientEmail: row.billingEmail,
        amountMinor: row.commissionAmountMinor,
        currency: 'EUR',
        paidAt: '2026-12-17T13:00:00.000Z',
        cardBrand: null,
        cardLast4: null,
        paymentReference: 'BH-testnr',
        stripeReceiptUrl: null,
      },
      locale: 'en',
      firstName: 'Staging',
    });
    const receiptEl = buildCommissionPaymentCompletedEmail({
      snapshot: { ...row, status: 'paid' },
      receipt: {
        receiptNumber: 'TEST-ONLY-R-NR',
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        workerBillingName: row.workerBillingName,
        recipientEmail: row.billingEmail,
        amountMinor: row.commissionAmountMinor,
        currency: 'EUR',
        paidAt: '2026-12-17T13:00:00.000Z',
        cardBrand: null,
        cardLast4: null,
        paymentReference: 'BH-testnr',
        stripeReceiptUrl: null,
      },
      locale: 'el',
      firstName: 'Staging',
    });

    expect(row.commissionVatMinor).toBe(0);
    expect(row.issuerVatNumber).toBeNull();
    expect(invoiceLines).toContain('VAT number: none — company is not VAT registered');
    expect(invoiceLines).toContain('BridgeHive is not VAT registered.');
    expect(invoiceLines).toContain('No VAT is charged on this commission.');
    expect(invoiceLines).toContain('The 17% commission is the total amount payable.');
    expect(invoiceLines).toContain('Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ.');
    expect(invoiceLines).toContain('Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.');
    expect(invoiceLines).toContain('Η προμήθεια 17% είναι το συνολικό πληρωτέο ποσό.');
    expect(invoiceLines).toContain('€27.20');
    expect(invoiceLines).not.toMatch(/zero-rated|VAT-exempt|VAT exempt|TEST-ONLY-CY/i);
    expect(receiptLines).toContain('No VAT is charged on this commission.');
    expect(receiptLines).toContain('€27.20');
    expect(invoiceEn.text).toContain('€27.20');
    expect(invoiceEn.text).toContain('No VAT is charged on this commission.');
    expect(invoiceEl.text).toContain('27,20');
    expect(invoiceEl.text).toContain('Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.');
    expect(receiptEn.text).toContain('€27.20');
    expect(receiptEl.text).toContain('27,20');
    expect(receiptEl.text).toContain('Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.');
  });

  it('keeps the frozen Test registered snapshot total at 17% after inclusive VAT split', () => {
    const split = splitVatInclusiveTotal(2720, 1900);
    expect(split).toEqual({ netMinor: 2286, vatMinor: 434, totalMinor: 2720 });
    const row = frozenTestSnapshot({
      invoiceId: '215b9bab-779e-4e9e-b67e-f7a31bf59a35',
      invoiceNumber: 'STG-AC-OK-1797510452922',
      issuerVatNumber: 'TEST-ONLY-CY99999999X',
      taxConfigurationStatus: 'registered_approved',
      taxRateBps: 1900,
      taxEffectiveDate: '2026-12-01',
      commissionNetMinor: 2286,
      commissionVatMinor: 434,
      taxLines: [
        { label: 'Net commission', amountMinor: 2286 },
        { label: 'VAT 19%', amountMinor: 434 },
      ],
    });
    const invoiceEn = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'en',
      firstName: 'Staging',
    });
    const invoiceEl = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'el',
      firstName: 'Staging',
    });
    expect(commissionInvoicePdfLines(row).map((line) => line.text).join('\n')).toContain(
      'VAT number: TEST-ONLY-CY99999999X',
    );
    expect(invoiceEn.text).toContain('€27.20');
    expect(invoiceEn.text).toContain('The 17% commission includes the approved VAT.');
    expect(invoiceEl.text).toContain('27,20');
    expect(invoiceEl.text).toContain('Η προμήθεια 17% περιλαμβάνει τον εγκεκριμένο ΦΠΑ.');
  });

  it('keeps the Test accounting SQL checksum and non-rewrite guards', () => {
    const sql = readFileSync(
      path.join(
        repoRoot,
        'supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql',
      ),
      'utf8',
    );
    expect(sql).toContain("default 'unconfigured'");
    expect(sql).toContain('Do not rewrite existing invoice, receipt, or document snapshot rows');
    expect(sql).not.toMatch(/update\s+public\.worker_commission_document_snapshots/i);
  });
});
