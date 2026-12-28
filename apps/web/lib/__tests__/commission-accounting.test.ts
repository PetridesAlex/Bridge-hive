import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  COMMISSION_DOCUMENT_ISSUER,
  COMMISSION_LIVE_ACCOUNTING_CONFIG,
  COMMISSION_OWNER_APPROVED_ACCOUNTING,
  COMMISSION_OWNER_REPORTED_ACCOUNTING_FACTS,
  COMMISSION_TAX_CONFIGURATION_STATUS,
  commissionAccountingNotice,
  commissionAccountingReadiness,
  commissionIssuerVatLine,
  commissionAccountingIssuedDate,
  freezeCommissionAccountingSnapshot,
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
  commissionInvoicePdfLayout,
  commissionReceiptPdfLines,
} from '@/lib/documents/commission-documents';

const repoRoot = path.join(__dirname, '../../../../');

function snapshot(
  overrides: Partial<CommissionDocumentSnapshot> = {},
): CommissionDocumentSnapshot {
  return {
    invoiceId: '11111111-1111-4111-8111-111111111111',
    invoiceNumber: 'SAMPLE-ACC-001',
    issuedAt: '2026-12-21T12:00:00.000Z',
    dueAt: '2026-12-31T12:00:00.000Z',
    currency: 'EUR',
    grossAmountMinor: 18750,
    approvedMinutes: 450,
    rateMinor: 2500,
    commissionRateBps: 1700,
    commissionAmountMinor: 3188,
    status: 'open',
    paidAt: null,
    collectionPolicy: 'manual',
    workerBillingName: 'Example Worker',
    billingEmail: 'worker@example.com',
    timesheetId: 'ts-1',
    assignmentId: 'as-1',
    shiftTitle: 'Approved shift',
    organizationName: 'Example Org',
    issuerLegalName: COMMISSION_DOCUMENT_ISSUER.legalName,
    issuerAddress: COMMISSION_DOCUMENT_ISSUER.address,
    issuerRegistration: COMMISSION_DOCUMENT_ISSUER.registrationNumber,
    issuerTin: COMMISSION_DOCUMENT_ISSUER.tin,
    issuerVatNumber: null,
    taxConfigurationStatus: 'unconfigured',
    taxLines: [],
    ...overrides,
  };
}

describe('commission accounting treatment', () => {
  it('records owner-approved Live non-registration and does not infer it from an empty VAT number', () => {
    expect(COMMISSION_TAX_CONFIGURATION_STATUS).toBe('non_registered_approved');
    expect(COMMISSION_LIVE_ACCOUNTING_CONFIG).toEqual({
      status: 'non_registered_approved',
      vatNumber: null,
      vatRateBps: null,
      vatEffectiveDate: null,
    });
    expect(COMMISSION_OWNER_APPROVED_ACCOUNTING.recordedAs).toBe(
      'owner_approved_not_independently_verified',
    );
    expect(COMMISSION_OWNER_APPROVED_ACCOUNTING.wordingEn).toBe(
      'BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.',
    );
    expect(COMMISSION_OWNER_REPORTED_ACCOUNTING_FACTS.recordedAs).toBe(
      'owner_reported_not_independently_verified',
    );
    expect(COMMISSION_OWNER_REPORTED_ACCOUNTING_FACTS.vatAppliedFor).toBe(false);
    expect(productionDocumentIssuanceBlockers()).toEqual([]);
    expect(commissionAccountingReadiness().ready).toBe(true);
    expect(
      productionDocumentIssuanceBlockers({
        taxConfigurationStatus: 'unconfigured',
        vatNumber: null,
      }),
    ).toContain('live_tax_treatment_unconfigured');
  });

  it('lets an explicitly approved non-registered treatment satisfy accounting readiness without a VAT number', () => {
    expect(
      commissionAccountingReadiness({
        status: 'non_registered_approved',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      }),
    ).toEqual({ ready: true, blockers: [] });
    expect(
      productionDocumentIssuanceBlockers({
        accountingConfig: {
          status: 'non_registered_approved',
          vatNumber: null,
          vatRateBps: null,
          vatEffectiveDate: null,
        },
      }),
    ).not.toContain('live_tax_treatment_unconfigured');
    expect(
      productionDocumentIssuanceBlockers({
        accountingConfig: {
          status: 'non_registered_approved',
          vatNumber: null,
          vatRateBps: null,
          vatEffectiveDate: null,
        },
      }),
    ).not.toContain('missing_issuer_tin');
  });

  it('keeps unknown and pending states blocked', () => {
    expect(
      commissionAccountingReadiness({
        status: 'unconfigured',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      }).blockers,
    ).toContain('live_tax_treatment_unconfigured');
    expect(
      commissionAccountingReadiness({
        status: 'registration_pending',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      }).blockers,
    ).toContain('live_tax_registration_pending');
  });

  it('requires approved number, rate and effective date for registered treatment', () => {
    expect(
      commissionAccountingReadiness({
        status: 'registered_approved',
        vatNumber: null,
        vatRateBps: 1900,
        vatEffectiveDate: '2026-12-01',
      }).ready,
    ).toBe(false);
    expect(
      commissionAccountingReadiness({
        status: 'registered_approved',
        vatNumber: 'CY12345678X',
        vatRateBps: null,
        vatEffectiveDate: '2026-12-01',
      }).blockers,
    ).toContain('missing_approved_vat_rate');
    expect(
      commissionAccountingReadiness({
        status: 'registered_approved',
        vatNumber: 'CY12345678X',
        vatRateBps: 1900,
        vatEffectiveDate: null,
      }).blockers,
    ).toContain('missing_vat_effective_date');
    expect(
      commissionAccountingReadiness({
        status: 'registered_approved',
        vatNumber: 'CY12345678X',
        vatRateBps: 1900,
        vatEffectiveDate: '2026-12-01',
      }),
    ).toEqual({ ready: true, blockers: [] });
  });

  it('keeps the 17% total and reconciles inclusive VAT without adding VAT above commission', () => {
    const split = splitVatInclusiveTotal(3188, 1900);
    expect(split.totalMinor).toBe(3188);
    expect(split.netMinor + split.vatMinor).toBe(3188);
    expect(split.vatMinor).toBeGreaterThan(0);
    const frozen = freezeCommissionAccountingSnapshot({
      config: {
        status: 'registered_approved',
        vatNumber: 'CY12345678X',
        vatRateBps: 1900,
        vatEffectiveDate: '2026-12-01',
      },
      issuedAt: '2026-12-21T12:00:00.000Z',
      commissionAmountMinor: 3188,
    });
    expect(frozen.commissionNetMinor + frozen.commissionVatMinor).toBe(3188);
    expect(frozen.taxConfigurationStatus).toBe('registered_approved');
    expect(commissionAccountingIssuedDate('2026-12-21T22:30:00.000Z')).toBe('2026-12-22');
    expect(
      freezeCommissionAccountingSnapshot({
        config: {
          status: 'registered_approved',
          vatNumber: 'CY12345678X',
          vatRateBps: 1900,
          vatEffectiveDate: '2026-12-22',
        },
        issuedAt: '2026-12-21T22:30:00.000Z',
        commissionAmountMinor: 3188,
      }).taxConfigurationStatus,
    ).toBe('registered_approved');
    const nonRegistered = freezeCommissionAccountingSnapshot({
      config: {
        status: 'non_registered_approved',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      },
      issuedAt: '2026-12-21T12:00:00.000Z',
      commissionAmountMinor: 3188,
    });
    expect(nonRegistered.commissionVatMinor).toBe(0);
    expect(nonRegistered.commissionNetMinor).toBe(3188);
    expect(nonRegistered.issuerVatNumber).toBeNull();
  });

  it('renders English and Greek non-registration wording without zero-rated or exempt labels', () => {
    const frozen = freezeCommissionAccountingSnapshot({
      config: {
        status: 'non_registered_approved',
        vatNumber: null,
        vatRateBps: null,
        vatEffectiveDate: null,
      },
      issuedAt: '2026-12-21T12:00:00.000Z',
      commissionAmountMinor: 3188,
    });
    const row = snapshot({
      taxConfigurationStatus: frozen.taxConfigurationStatus,
      issuerVatNumber: frozen.issuerVatNumber,
      taxLines: frozen.taxLines,
      commissionNetMinor: frozen.commissionNetMinor,
      commissionVatMinor: frozen.commissionVatMinor,
    });
    const invoiceLines = commissionInvoicePdfLines(row).map((line) => line.text).join('\n');
    const receiptLines = commissionReceiptPdfLines(
      {
        receiptNumber: 'SAMPLE-R-ACC',
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        workerBillingName: row.workerBillingName,
        recipientEmail: row.billingEmail,
        amountMinor: row.commissionAmountMinor,
        currency: row.currency,
        paidAt: '2026-12-21T13:00:00.000Z',
        cardBrand: 'visa',
        cardLast4: '4242',
        paymentReference: 'BH-abcdef',
        stripeReceiptUrl: null,
      },
      { snapshot: row },
    )
      .map((line) => line.text)
      .join('\n');
    const invoiceEn = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'en',
      firstName: 'Example',
    });
    const invoiceEl = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'el',
      firstName: 'Example',
    });
    const receiptEl = buildCommissionPaymentCompletedEmail({
      snapshot: { ...row, status: 'paid' },
      receipt: {
        receiptNumber: 'SAMPLE-R-ACC',
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        workerBillingName: row.workerBillingName,
        recipientEmail: row.billingEmail,
        amountMinor: row.commissionAmountMinor,
        currency: 'EUR',
        paidAt: '2026-12-21T13:00:00.000Z',
        cardBrand: 'visa',
        cardLast4: '4242',
        paymentReference: 'BH-abcdef',
        stripeReceiptUrl: null,
      },
      locale: 'el',
      firstName: 'Example',
    });

    expect(invoiceLines).toContain('VAT number: none — company is not VAT registered');
    expect(invoiceLines).toContain('BridgeHive is not VAT registered.');
    expect(invoiceLines).toContain('No VAT is charged on this commission.');
    expect(invoiceLines).toContain('Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ.');
    expect(invoiceLines).toContain('€31.88');
    expect(invoiceLines).not.toMatch(/zero-rated|VAT-exempt|VAT exempt|CY60418646N/i);
    expect(receiptLines).toContain('No VAT is charged on this commission.');
    expect(receiptLines).toContain('€31.88');
    expect(invoiceEn.text).toContain('No VAT is charged on this commission.');
    expect(invoiceEn.text).toContain('€31.88');
    expect(invoiceEl.text).toContain('Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.');
    expect(receiptEl.text).toContain('Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.');
    expect(commissionIssuerVatLine({
      taxConfigurationStatus: 'unconfigured',
      vatNumber: null,
    })).toBe('VAT number: not recorded');
    expect(
      commissionAccountingNotice({
        taxConfigurationStatus: 'non_registered_approved',
        taxLines: [],
        currency: 'EUR',
        locale: 'en',
      }).join(' '),
    ).not.toMatch(/zero-rated|exempt/i);
  });

  it('renders registered net, VAT and total from the frozen snapshot', () => {
    const frozen = freezeCommissionAccountingSnapshot({
      config: {
        status: 'registered_approved',
        vatNumber: 'CY12345678X',
        vatRateBps: 1900,
        vatEffectiveDate: '2026-12-01',
      },
      issuedAt: '2026-12-21T12:00:00.000Z',
      commissionAmountMinor: 3188,
    });
    const row = snapshot({
      taxConfigurationStatus: frozen.taxConfigurationStatus,
      issuerVatNumber: frozen.issuerVatNumber,
      taxRateBps: frozen.taxRateBps,
      taxEffectiveDate: frozen.taxEffectiveDate,
      commissionNetMinor: frozen.commissionNetMinor,
      commissionVatMinor: frozen.commissionVatMinor,
      taxLines: frozen.taxLines,
    });
    const layout = commissionInvoicePdfLayout(row);
    const invoiceEl = buildCommissionInvoiceIssuedEmail({
      snapshot: row,
      locale: 'el',
      firstName: 'Example',
    });
    expect(layout.totals.map((item) => item.label)).toEqual([
      'Net commission',
      'VAT',
      'Amount due',
    ]);
    expect(layout.totals[2]?.value).toContain('31.88');
    expect(commissionInvoicePdfLines(row).map((line) => line.text).join('\n')).toContain(
      'VAT number: CY12345678X',
    );
    expect(invoiceEl.text).toContain('Η προμήθεια 17% περιλαμβάνει τον εγκεκριμένο ΦΠΑ.');
    expect(invoiceEl.text).toContain('31,88');
  });

  it('keeps deferred accounting SQL from rewriting existing snapshots or selecting non-registration from empty VAT fields', () => {
    const sql = readFileSync(
      path.join(
        repoRoot,
        'supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('DEFERRED');
    expect(sql).toContain("default 'unconfigured'");
    expect(sql).toContain('Empty VAT fields never select non-registration');
    expect(sql).toContain('Do not rewrite existing invoice, receipt, or document snapshot rows');
    expect(sql).toContain('if found then');
    expect(sql).toContain('return v_row;');
    expect(sql).not.toMatch(/update\s+public\.worker_commission_document_snapshots/i);
    expect(sql).toContain("values (true, 'unconfigured')");
  });
});
