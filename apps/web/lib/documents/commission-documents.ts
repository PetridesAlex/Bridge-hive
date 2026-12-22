import {
  COMMISSION_DOCUMENT_ISSUER,
  COMMISSION_DOCUMENT_RACE_RULE,
  COMMISSION_DOCUMENT_SUPPORT_EMAIL,
  COMMISSION_DOCUMENT_WEBSITE,
  authenticatedInvoiceUrl,
  canCreatePaymentReceipt,
  commissionBasisLabel,
  commissionDocumentTaxNotice,
  commissionRateLabel,
  customerSafePaymentReference,
  documentWatermark,
  formatDocumentDate,
  formatDocumentMoney,
  productionDocumentIssuanceBlockers,
  type CommissionDocumentLocale,
  type CommissionDocumentSnapshot,
  type CommissionReceiptRecord,
} from '@bridge-hive/domain';

import { renderSimplePdf } from '@/lib/documents/pdf';

export { COMMISSION_DOCUMENT_RACE_RULE };

export type PdfLine = { text: string; bold?: boolean; size?: number };

function issuerIdentityLines(
  snapshot?: Pick<
    CommissionDocumentSnapshot,
    'issuerLegalName' | 'issuerAddress' | 'issuerRegistration' | 'issuerTin' | 'issuerVatNumber'
  >,
): PdfLine[] {
  const legalName = snapshot?.issuerLegalName || COMMISSION_DOCUMENT_ISSUER.legalName;
  const address = snapshot?.issuerAddress || COMMISSION_DOCUMENT_ISSUER.address;
  const registration = snapshot?.issuerRegistration || COMMISSION_DOCUMENT_ISSUER.registrationNumber;
  const tin = snapshot?.issuerTin || COMMISSION_DOCUMENT_ISSUER.tin;
  const vatNumber = snapshot?.issuerVatNumber ?? COMMISSION_DOCUMENT_ISSUER.vatNumber;
  const addressLines = address.includes('\n')
    ? address.split('\n').map((part) => part.trim()).filter(Boolean)
    : address === COMMISSION_DOCUMENT_ISSUER.address
      ? [...COMMISSION_DOCUMENT_ISSUER.addressLines]
      : [address];

  return [
    { text: legalName, size: 10 },
    ...addressLines.map((text) => ({ text, size: 9 })),
    { text: `Company registration: ${registration}`, size: 9 },
    { text: `TIN: ${tin}`, size: 9 },
    {
      text: vatNumber ? `VAT number: ${vatNumber}` : 'VAT number: not recorded',
      size: 9,
    },
  ];
}

export function commissionInvoicePdfLines(
  snapshot: CommissionDocumentSnapshot,
  options?: { watermark?: 'sample' | 'test' | null; invoiceUrl?: string },
): PdfLine[] {
  const locale: CommissionDocumentLocale = 'en';
  const mark = documentWatermark(options?.watermark ?? null);
  const taxNote = commissionDocumentTaxNotice({
    taxConfigurationStatus: snapshot.taxConfigurationStatus,
    taxLines: snapshot.taxLines,
    currency: snapshot.currency,
    locale,
    testSyntheticFixture: options?.watermark === 'test' || options?.watermark === 'sample',
  });

  return [
    ...(mark ? [{ text: mark, bold: true, size: 11 }] : []),
    { text: 'BRIDGEHIVE', bold: true, size: 16 },
    { text: 'COMMISSION INVOICE', bold: true, size: 14 },
    ...issuerIdentityLines(snapshot),
    { text: `Invoice ${snapshot.invoiceNumber}`, bold: true, size: 12 },
    { text: `Issued: ${formatDocumentDate(snapshot.issuedAt, locale)}`, size: 10 },
    { text: `Due: ${formatDocumentDate(snapshot.dueAt, locale)}`, size: 10 },
    { text: `Status: ${snapshot.status}`, size: 10 },
    { text: `Bill to: ${snapshot.workerBillingName}`, size: 10 },
    { text: `Account email: ${snapshot.billingEmail}`, size: 10 },
    { text: 'Commission for approved completed work', bold: true, size: 11 },
    {
      text: `Timesheet/shift reference: ${snapshot.shiftTitle || snapshot.timesheetId}`,
      size: 9,
    },
    { text: `Commission basis: ${commissionBasisLabel(snapshot, locale)}`, size: 9 },
    { text: `Commission rate: ${commissionRateLabel(snapshot.commissionRateBps)}`, size: 10 },
    {
      text: `Subtotal ${formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale)}`,
      size: 10,
    },
    ...taxNote.map((text) => ({ text, size: 9 })),
    {
      text: `TOTAL ${formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale)}`,
      bold: true,
      size: 12,
    },
    {
      text: `View this invoice: ${options?.invoiceUrl ?? authenticatedInvoiceUrl(snapshot.invoiceId)}`,
      size: 8,
    },
    {
      text: 'Commission payable to BridgeHive. Worker wages are paid by the organization.',
      size: 9,
    },
    {
      text: `Support: ${COMMISSION_DOCUMENT_SUPPORT_EMAIL} | ${COMMISSION_DOCUMENT_WEBSITE.replace('https://', '')}`,
      size: 9,
    },
  ];
}

export function commissionReceiptPdfLines(
  receipt: CommissionReceiptRecord,
  options?: {
    watermark?: 'sample' | 'test' | null;
    snapshot?: Pick<
      CommissionDocumentSnapshot,
      | 'issuerLegalName'
      | 'issuerAddress'
      | 'issuerRegistration'
      | 'issuerTin'
      | 'issuerVatNumber'
      | 'taxConfigurationStatus'
      | 'taxLines'
      | 'currency'
    >;
  },
): PdfLine[] {
  const locale: CommissionDocumentLocale = 'en';
  const mark =
    options?.watermark === 'sample'
      ? 'SAMPLE — NOT A PAYMENT CONFIRMATION'
      : documentWatermark(options?.watermark ?? null);
  const method =
    receipt.cardBrand && receipt.cardLast4
      ? `${receipt.cardBrand} ending ${receipt.cardLast4}`
      : 'Card details unavailable';
  const taxNote = commissionDocumentTaxNotice({
    taxConfigurationStatus: options?.snapshot?.taxConfigurationStatus ?? 'unconfigured',
    taxLines: options?.snapshot?.taxLines ?? [],
    currency: receipt.currency,
    locale,
    testSyntheticFixture: options?.watermark === 'test' || options?.watermark === 'sample',
  });

  return [
    ...(mark ? [{ text: mark, bold: true, size: 11 }] : []),
    { text: 'BRIDGEHIVE', bold: true, size: 16 },
    { text: 'PAYMENT RECEIPT', bold: true, size: 14 },
    { text: receipt.receiptNumber, bold: true, size: 12 },
    ...issuerIdentityLines(options?.snapshot),
    { text: 'PAYMENT COMPLETED', bold: true, size: 12 },
    { text: 'Commission payment to BridgeHive', size: 11 },
    { text: `Invoice reference: ${receipt.invoiceNumber}`, size: 10 },
    { text: `Worker: ${receipt.workerBillingName}`, size: 10 },
    { text: `Account email: ${receipt.recipientEmail}`, size: 10 },
    {
      text: `Amount received: ${formatDocumentMoney(receipt.amountMinor, receipt.currency, locale)}`,
      size: 10,
    },
    { text: `Paid on: ${formatDocumentDate(receipt.paidAt, locale)}`, size: 10 },
    { text: `Payment method: ${method}`, size: 10 },
    { text: `Payment reference: ${receipt.paymentReference}`, size: 10 },
    ...taxNote.map((text) => ({ text, size: 9 })),
    { text: 'No further payment is required for this invoice.', size: 10 },
    {
      text: "This receipt confirms the worker's commission payment to BridgeHive.",
      size: 9,
    },
    {
      text: 'It is not confirmation of a wage payment to the worker or a bank payout.',
      size: 9,
    },
    {
      text: `Support: ${COMMISSION_DOCUMENT_SUPPORT_EMAIL} | ${COMMISSION_DOCUMENT_WEBSITE.replace('https://', '')}`,
      size: 9,
    },
  ];
}

export async function renderCommissionInvoicePdf(
  snapshot: CommissionDocumentSnapshot,
  options?: { watermark?: 'sample' | 'test' | null; invoiceUrl?: string },
): Promise<Uint8Array> {
  return renderSimplePdf(commissionInvoicePdfLines(snapshot, options));
}

export async function renderCommissionReceiptPdf(
  receipt: CommissionReceiptRecord,
  options?: {
    watermark?: 'sample' | 'test' | null;
    snapshot?: Pick<
      CommissionDocumentSnapshot,
      | 'issuerLegalName'
      | 'issuerAddress'
      | 'issuerRegistration'
      | 'issuerTin'
      | 'issuerVatNumber'
      | 'taxConfigurationStatus'
      | 'taxLines'
      | 'currency'
    >;
  },
): Promise<Uint8Array> {
  return renderSimplePdf(commissionReceiptPdfLines(receipt, options));
}

export function assertReceiptAllowed(input: {
  invoiceStatus: string;
  webhookSettled: boolean;
  providerState?: string | null;
  amountMinor: number;
  currency: string;
  expectedAmountMinor: number;
  expectedCurrency: string;
}): void {
  if (
    !canCreatePaymentReceipt({
      invoiceStatus: input.invoiceStatus,
      webhookSettled: input.webhookSettled,
      amountMinor: input.amountMinor,
      currency: input.currency,
      expectedAmountMinor: input.expectedAmountMinor,
      expectedCurrency: input.expectedCurrency,
    })
  ) {
    throw new Error('receipt_not_allowed');
  }
}

export function productionIssuanceReport(): string[] {
  return productionDocumentIssuanceBlockers();
}

export function parseDocumentTaxLines(
  value: unknown,
): Array<{ label: string; amountMinor: number }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { label?: unknown; amountMinor?: unknown; amount_minor?: unknown };
    const label = typeof row.label === 'string' ? row.label.trim() : '';
    const amount = Number(row.amountMinor ?? row.amount_minor);
    if (!label || !Number.isFinite(amount)) return [];
    return [{ label, amountMinor: amount }];
  });
}

export function receiptFromSettlement(input: {
  receiptNumber: string;
  snapshot: CommissionDocumentSnapshot;
  paidAt: string;
  paymentIntentId: string | null;
  cardBrand?: string | null;
  cardLast4?: string | null;
  recipientEmail: string;
  stripeReceiptUrl?: string | null;
}): CommissionReceiptRecord {
  return {
    receiptNumber: input.receiptNumber,
    invoiceId: input.snapshot.invoiceId,
    invoiceNumber: input.snapshot.invoiceNumber,
    workerBillingName: input.snapshot.workerBillingName,
    recipientEmail: input.recipientEmail,
    amountMinor: input.snapshot.commissionAmountMinor,
    currency: input.snapshot.currency,
    paidAt: input.paidAt,
    cardBrand: input.cardBrand ?? null,
    cardLast4: input.cardLast4 ?? null,
    paymentReference: customerSafePaymentReference(input.paymentIntentId),
    stripeReceiptUrl: input.stripeReceiptUrl ?? null,
  };
}
