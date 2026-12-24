/**
 * Commission invoice documents and payment receipts.
 * Financial totals come from the persisted invoice. This module does not
 * recalculate commission, invent tax, or treat a TIN as a VAT number.
 */

import {
  COMMISSION_LIVE_ACCOUNTING_CONFIG,
  commissionAccountingIsReadyStatus,
  commissionAccountingNotice,
  commissionAccountingReadiness,
  type CommissionAccountingConfig,
} from './commission-accounting';
import { formatMoneyMinor } from './money';

export const COMMISSION_DOCUMENT_SUPPORT_EMAIL = 'support@bridgehive.app';
export const COMMISSION_DOCUMENT_WEBSITE = 'https://bridgehive.app';

/**
 * Verified against the company incorporation certificate and tax-registration
 * confirmation. Those source documents are not stored in this repository.
 * Registered-office wording follows the certificate.
 */
export const COMMISSION_DOCUMENT_ISSUER = {
  legalName: 'BRIDGEHIVE MEDICAL RECRUITMENT LIMITED',
  addressLines: [
    'Αρχιεπισκόπου Μακαρίου Γ’ 237',
    'DIANA HOUSE, 5ος όροφος, Διαμ./Γραφείο 518',
    '3105 Λεμεσός, Κύπρος',
  ],
  address:
    'Αρχιεπισκόπου Μακαρίου Γ’ 237, DIANA HOUSE, 5ος όροφος, Διαμ./Γραφείο 518, 3105 Λεμεσός, Κύπρος',
  registrationNumber: 'HE 498387',
  tin: '60418646N',
  tinIsVatNumber: false,
  vatNumber: null as string | null,
  supportEmail: COMMISSION_DOCUMENT_SUPPORT_EMAIL,
  website: COMMISSION_DOCUMENT_WEBSITE,
} as const;

/** Live accounting treatment stays unset until an approved configuration exists. */
export const COMMISSION_TAX_CONFIGURATION_STATUS = COMMISSION_LIVE_ACCOUNTING_CONFIG.status;

export { commissionAccountingIsReadyStatus };

export const TEST_SYNTHETIC_ACCOUNTING_FIXTURE = {
  label: 'TEST SYNTHETIC ACCOUNTING FIXTURE — NOT APPROVED LIVE TAX TREATMENT',
  taxConfigurationStatus: 'test_synthetic_fixture',
  vatNumber: null as string | null,
  taxLines: [] as Array<{ label: string; amountMinor: number }>,
} as const;

export const COMMISSION_DOCUMENT_RACE_RULE =
  'If payment settles before the original invoice email is sent, that email uses paid wording and does not ask the worker to pay. The separate payment-completed email is still sent once.';

export type CommissionDocumentLocale = 'en' | 'el';
export type CommissionDocumentKind = 'invoice_issued' | 'payment_completed';
export type CommissionDeliveryPurpose = 'original' | 'resend';
export type CommissionInvoicePaymentState =
  | 'open'
  | 'payment_processing'
  | 'past_due'
  | 'paid'
  | 'void'
  | 'cancelled'
  | string;

export type CommissionDocumentSnapshot = {
  invoiceId: string;
  invoiceNumber: string;
  issuedAt: string;
  dueAt: string;
  currency: string;
  grossAmountMinor: number;
  approvedMinutes: number;
  rateMinor: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  status: CommissionInvoicePaymentState;
  paidAt: string | null;
  collectionPolicy: 'charge_on_issue' | 'manual' | null;
  workerBillingName: string;
  billingEmail: string;
  timesheetId: string;
  assignmentId: string;
  shiftTitle: string | null;
  organizationName: string | null;
  issuerLegalName: string;
  issuerAddress: string;
  issuerRegistration: string;
  issuerTin: string;
  issuerVatNumber: string | null;
  taxConfigurationStatus: string;
  taxLines: Array<{ label: string; amountMinor: number }>;
  taxRateBps?: number | null;
  taxEffectiveDate?: string | null;
  commissionNetMinor?: number | null;
  commissionVatMinor?: number | null;
};

export type CommissionReceiptRecord = {
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  workerBillingName: string;
  recipientEmail: string;
  amountMinor: number;
  currency: string;
  paidAt: string;
  cardBrand: string | null;
  cardLast4: string | null;
  paymentReference: string;
  stripeReceiptUrl: string | null;
};

export function productionDocumentIssuanceBlockers(input?: {
  issuerLegalName?: string | null;
  issuerAddress?: string | null;
  issuerRegistration?: string | null;
  issuerTin?: string | null;
  taxConfigurationStatus?: string | null;
  vatNumber?: string | null;
  vatRateBps?: number | null;
  vatEffectiveDate?: string | null;
  accountingConfig?: CommissionAccountingConfig;
}): string[] {
  const blockers: string[] = [];
  const issuer = {
    legalName: input?.issuerLegalName ?? COMMISSION_DOCUMENT_ISSUER.legalName,
    address: input?.issuerAddress ?? COMMISSION_DOCUMENT_ISSUER.address,
    registration: input?.issuerRegistration ?? COMMISSION_DOCUMENT_ISSUER.registrationNumber,
    tin: input?.issuerTin ?? COMMISSION_DOCUMENT_ISSUER.tin,
  };
  if (!issuer.legalName.trim()) blockers.push('missing_issuer_legal_name');
  if (!issuer.address.trim()) blockers.push('missing_issuer_address');
  if (!issuer.registration.trim()) blockers.push('missing_issuer_registration');
  if (!issuer.tin.trim()) blockers.push('missing_issuer_tin');

  const config: CommissionAccountingConfig = input?.accountingConfig ?? {
    status:
      input?.taxConfigurationStatus === 'non_registered_approved' ||
      input?.taxConfigurationStatus === 'registration_pending' ||
      input?.taxConfigurationStatus === 'registered_approved'
        ? input.taxConfigurationStatus
        : COMMISSION_LIVE_ACCOUNTING_CONFIG.status,
    vatNumber: input?.vatNumber ?? COMMISSION_LIVE_ACCOUNTING_CONFIG.vatNumber,
    vatRateBps: input?.vatRateBps ?? COMMISSION_LIVE_ACCOUNTING_CONFIG.vatRateBps,
    vatEffectiveDate: input?.vatEffectiveDate ?? COMMISSION_LIVE_ACCOUNTING_CONFIG.vatEffectiveDate,
  };
  // An empty VAT number never selects non-registration by itself.
  if (!input?.accountingConfig && !input?.taxConfigurationStatus) {
    config.status = COMMISSION_LIVE_ACCOUNTING_CONFIG.status;
    config.vatNumber = COMMISSION_LIVE_ACCOUNTING_CONFIG.vatNumber;
    config.vatRateBps = COMMISSION_LIVE_ACCOUNTING_CONFIG.vatRateBps;
    config.vatEffectiveDate = COMMISSION_LIVE_ACCOUNTING_CONFIG.vatEffectiveDate;
  }
  blockers.push(...commissionAccountingReadiness(config).blockers);
  return blockers;
}

export function commissionDocumentTaxNotice(input: {
  taxConfigurationStatus: string;
  taxLines: Array<{ label: string; amountMinor: number }>;
  currency: string;
  locale: CommissionDocumentLocale;
  testSyntheticFixture?: boolean;
  vatRateBps?: number | null;
  commissionAmountMinor?: number | null;
  commissionNetMinor?: number | null;
  commissionVatMinor?: number | null;
}): string[] {
  if (input.testSyntheticFixture) {
    return [TEST_SYNTHETIC_ACCOUNTING_FIXTURE.label];
  }
  if (input.taxConfigurationStatus === 'approved' && input.taxLines.length > 0) {
    return input.taxLines.map(
      (line) => `${line.label} ${formatDocumentMoney(line.amountMinor, input.currency, input.locale)}`,
    );
  }
  return commissionAccountingNotice({
    taxConfigurationStatus: input.taxConfigurationStatus,
    taxLines: input.taxLines,
    currency: input.currency,
    locale: input.locale,
    vatRateBps: input.vatRateBps,
    commissionAmountMinor: input.commissionAmountMinor,
    commissionNetMinor: input.commissionNetMinor,
    commissionVatMinor: input.commissionVatMinor,
  });
}

export function canCreatePaymentReceipt(input: {
  invoiceStatus: CommissionInvoicePaymentState;
  webhookSettled: boolean;
  amountMinor: number;
  currency: string;
  expectedAmountMinor: number;
  expectedCurrency: string;
}): boolean {
  if (!input.webhookSettled) return false;
  if (input.invoiceStatus !== 'paid') return false;
  if (input.amountMinor !== input.expectedAmountMinor) return false;
  return input.currency.trim().toUpperCase() === input.expectedCurrency.trim().toUpperCase();
}

export function receiptForbiddenForProviderState(state: string | null | undefined): boolean {
  const value = (state ?? '').trim().toLowerCase();
  return [
    'processing',
    'requires_action',
    'requires_payment_method',
    'requires_confirmation',
    'failed',
    'canceled',
    'cancelled',
    'payment_failed',
  ].includes(value);
}

export function originalDeliveryDedupeKey(
  invoiceId: string,
  kind: CommissionDocumentKind,
): string {
  return `${invoiceId}:${kind}:original`;
}

export function invoiceEmailPaymentParagraph(input: {
  status: CommissionInvoicePaymentState;
  collectionPolicy: 'charge_on_issue' | 'manual' | null;
  locale: CommissionDocumentLocale;
}): string {
  if (input.status === 'paid') {
    return input.locale === 'el'
      ? 'Αυτό το τιμολόγιο έχει εξοφληθεί. Δεν απαιτείται άλλη πληρωμή.'
      : 'This invoice has been paid. No further payment is required.';
  }
  if (input.collectionPolicy === 'charge_on_issue') {
    return input.locale === 'el'
      ? 'Σύμφωνα με την εξουσιοδότηση της αποθηκευμένης κάρτας σας, αυτό το τιμολόγιο έχει προγραμματιστεί για είσπραξη κατά την έκδοση. Ανοίξτε το τιμολόγιο για να δείτε την τρέχουσα κατάσταση πληρωμής.'
      : 'Under your saved-card authorization, this invoice is scheduled for collection when issued. Open the invoice to see its current payment status.';
  }
  return input.locale === 'el'
    ? 'Ανοίξτε το τιμολόγιο στο BridgeHive για να ολοκληρώσετε την πληρωμή.'
    : 'Open the invoice in BridgeHive to complete your payment.';
}

export function customerSafePaymentReference(paymentIntentId: string | null | undefined): string {
  const value = paymentIntentId?.trim() ?? '';
  if (!value) return '—';
  const tail = value.slice(-6);
  return `BH-${tail}`;
}

export function formatDocumentMoney(
  amountMinor: number,
  currency: string,
  locale: CommissionDocumentLocale,
): string {
  return formatMoneyMinor(amountMinor, currency, locale === 'el' ? 'el-CY' : 'en-CY');
}

export function formatDocumentDate(iso: string, locale: CommissionDocumentLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'el' ? 'el-CY' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Nicosia',
  }).format(date);
}

export function authenticatedInvoiceUrl(invoiceId: string, webOrigin = 'https://bridgehive.app'): string {
  return `${webOrigin.replace(/\/$/, '')}/invoices/${encodeURIComponent(invoiceId)}`;
}

export function canAccessCommissionDocument(input: {
  requesterId: string | null | undefined;
  ownerWorkerId: string;
  isFinanceAdmin: boolean;
}): boolean {
  if (!input.requesterId) return false;
  if (input.requesterId === input.ownerWorkerId) return true;
  return input.isFinanceAdmin;
}

export function maskEmailForDisplay(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

export function documentWatermark(kind: 'sample' | 'test' | null): string | null {
  if (kind === 'sample') return 'SAMPLE — NOT AN ISSUED INVOICE';
  if (kind === 'test') return 'TEST — NOT A LIVE PAYMENT';
  return null;
}

export function commissionBasisLabel(snapshot: CommissionDocumentSnapshot, locale: CommissionDocumentLocale): string {
  const gross = formatDocumentMoney(snapshot.grossAmountMinor, snapshot.currency, locale);
  const hours = (snapshot.approvedMinutes / 60).toFixed(2);
  return locale === 'el'
    ? `${gross} εγκεκριμένο μικτό ποσό · ${hours} ώρες`
    : `${gross} approved gross · ${hours} hours`;
}

export function commissionRateLabel(rateBps: number): string {
  const pct = rateBps / 100;
  return `${pct.toFixed(rateBps % 100 === 0 ? 0 : 2)}%`;
}
