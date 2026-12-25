import {
  COMMISSION_DOCUMENT_ISSUER,
  TEST_SYNTHETIC_ACCOUNTING_FIXTURE,
  canAccessCommissionDocument,
  canCreatePaymentReceipt,
  commissionDocumentTaxNotice,
  customerSafePaymentReference,
  invoiceEmailPaymentParagraph,
  originalDeliveryDedupeKey,
  productionDocumentIssuanceBlockers,
  receiptForbiddenForProviderState,
} from '../commission-documents';

describe('commission documents', () => {
  it('keeps verified issuer identity and does not treat TIN as VAT', () => {
    expect(COMMISSION_DOCUMENT_ISSUER.legalName).toBe('BRIDGEHIVE MEDICAL RECRUITMENT LIMITED');
    expect(COMMISSION_DOCUMENT_ISSUER.tin).toBe('60418646N');
    expect(COMMISSION_DOCUMENT_ISSUER.registrationNumber).toBe('HE 498387');
    expect(COMMISSION_DOCUMENT_ISSUER.tinIsVatNumber).toBe(false);
    expect(COMMISSION_DOCUMENT_ISSUER.vatNumber).toBeNull();
    expect(COMMISSION_DOCUMENT_ISSUER.address).toContain('Αρχιεπισκόπου Μακαρίου Γ’ 237');
    expect(COMMISSION_DOCUMENT_ISSUER.website).toBe('https://bridgehive.app');
    expect(productionDocumentIssuanceBlockers()).toEqual([]);
    expect(productionDocumentIssuanceBlockers()).not.toContain('missing_issuer_tin');
    expect(
      productionDocumentIssuanceBlockers({
        taxConfigurationStatus: 'unconfigured',
        vatNumber: null,
      }),
    ).toContain('live_tax_treatment_unconfigured');
    expect(
      commissionDocumentTaxNotice({
        taxConfigurationStatus: 'unconfigured',
        taxLines: [],
        currency: 'EUR',
        locale: 'en',
      }).join(' '),
    ).toContain('Live accounting treatment is not configured');
    expect(
      commissionDocumentTaxNotice({
        taxConfigurationStatus: TEST_SYNTHETIC_ACCOUNTING_FIXTURE.taxConfigurationStatus,
        taxLines: [],
        currency: 'EUR',
        locale: 'en',
        testSyntheticFixture: true,
      }),
    ).toEqual([TEST_SYNTHETIC_ACCOUNTING_FIXTURE.label]);
  });

  it('creates a receipt only for a webhook-settled paid invoice with matching amount', () => {
    expect(
      canCreatePaymentReceipt({
        invoiceStatus: 'paid',
        webhookSettled: true,
        amountMinor: 2720,
        currency: 'EUR',
        expectedAmountMinor: 2720,
        expectedCurrency: 'eur',
      }),
    ).toBe(true);
    expect(
      canCreatePaymentReceipt({
        invoiceStatus: 'payment_processing',
        webhookSettled: true,
        amountMinor: 2720,
        currency: 'EUR',
        expectedAmountMinor: 2720,
        expectedCurrency: 'EUR',
      }),
    ).toBe(false);
    expect(receiptForbiddenForProviderState('requires_action')).toBe(true);
    expect(receiptForbiddenForProviderState('requires_payment_method')).toBe(true);
    expect(receiptForbiddenForProviderState('succeeded')).toBe(false);
  });

  it('dedupes the original business notification and uses paid wording after settlement', () => {
    expect(originalDeliveryDedupeKey('inv-1', 'invoice_issued')).toBe(
      'inv-1:invoice_issued:original',
    );
    expect(
      invoiceEmailPaymentParagraph({
        status: 'paid',
        collectionPolicy: 'charge_on_issue',
        locale: 'en',
      }),
    ).toContain('No further payment is required');
    expect(
      invoiceEmailPaymentParagraph({
        status: 'open',
        collectionPolicy: 'manual',
        locale: 'en',
      }),
    ).toContain('complete your payment');
    expect(
      invoiceEmailPaymentParagraph({
        status: 'open',
        collectionPolicy: 'charge_on_issue',
        locale: 'el',
      }),
    ).toContain('προγραμματιστεί');
  });

  it('blocks another worker from a document and keeps payment references short', () => {
    expect(
      canAccessCommissionDocument({
        requesterId: 'worker-b',
        ownerWorkerId: 'worker-a',
        isFinanceAdmin: false,
      }),
    ).toBe(false);
    expect(
      canAccessCommissionDocument({
        requesterId: 'worker-a',
        ownerWorkerId: 'worker-a',
        isFinanceAdmin: false,
      }),
    ).toBe(true);
    expect(customerSafePaymentReference('pi_1234567890abcdef')).toBe('BH-abcdef');
    expect(customerSafePaymentReference('pi_1234567890abcdef')).not.toContain('pi_1234567890');
  });
});
