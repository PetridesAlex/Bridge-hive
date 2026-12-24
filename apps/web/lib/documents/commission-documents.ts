import {
  COMMISSION_DOCUMENT_ISSUER,
  COMMISSION_DOCUMENT_RACE_RULE,
  COMMISSION_DOCUMENT_SUPPORT_EMAIL,
  COMMISSION_DOCUMENT_WEBSITE,
  authenticatedInvoiceUrl,
  canCreatePaymentReceipt,
  commissionBasisLabel,
  commissionDocumentTaxNotice,
  commissionIssuerVatLine,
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

import { renderCommissionPdfLayout, type CommissionPdfLayout } from '@/lib/documents/pdf';

export { COMMISSION_DOCUMENT_RACE_RULE };

export type PdfLine = { text: string; bold?: boolean; size?: number };

function snapshotTaxNotice(
  snapshot:
    | Pick<
        CommissionDocumentSnapshot,
        | 'taxConfigurationStatus'
        | 'taxLines'
        | 'currency'
        | 'taxRateBps'
        | 'commissionAmountMinor'
        | 'commissionNetMinor'
        | 'commissionVatMinor'
      >
    | undefined,
  locale: CommissionDocumentLocale,
  watermark?: 'sample' | 'test' | null,
): string[] {
  return commissionDocumentTaxNotice({
    taxConfigurationStatus: snapshot?.taxConfigurationStatus ?? 'unconfigured',
    taxLines: snapshot?.taxLines ?? [],
    currency: snapshot?.currency ?? 'EUR',
    locale,
    testSyntheticFixture: watermark === 'test' || watermark === 'sample',
    vatRateBps: snapshot?.taxRateBps,
    commissionAmountMinor: snapshot?.commissionAmountMinor,
    commissionNetMinor: snapshot?.commissionNetMinor,
    commissionVatMinor: snapshot?.commissionVatMinor,
  });
}

function bilingualTaxNotes(
  snapshot:
    | Pick<
        CommissionDocumentSnapshot,
        | 'taxConfigurationStatus'
        | 'taxLines'
        | 'currency'
        | 'taxRateBps'
        | 'commissionAmountMinor'
        | 'commissionNetMinor'
        | 'commissionVatMinor'
      >
    | undefined,
  watermark?: 'sample' | 'test' | null,
): string[] {
  if (watermark === 'test' || watermark === 'sample') {
    return snapshotTaxNotice(snapshot, 'en', watermark);
  }
  return [...snapshotTaxNotice(snapshot, 'en', watermark), ...snapshotTaxNotice(snapshot, 'el', watermark)];
}

function issuerIdentityLines(
  snapshot?: Pick<
    CommissionDocumentSnapshot,
    | 'issuerLegalName'
    | 'issuerAddress'
    | 'issuerRegistration'
    | 'issuerTin'
    | 'issuerVatNumber'
    | 'taxConfigurationStatus'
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
      text: commissionIssuerVatLine({
        taxConfigurationStatus: snapshot?.taxConfigurationStatus ?? 'unconfigured',
        vatNumber,
        locale: 'en',
      }),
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
  const taxNote = bilingualTaxNotes(snapshot, options?.watermark);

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
    ...(snapshot.taxConfigurationStatus === 'registered_approved' &&
    snapshot.commissionNetMinor != null &&
    snapshot.commissionVatMinor != null
      ? [
          {
            text: `Net commission ${formatDocumentMoney(snapshot.commissionNetMinor, snapshot.currency, locale)}`,
            size: 10,
          },
          {
            text: `VAT ${formatDocumentMoney(snapshot.commissionVatMinor, snapshot.currency, locale)}`,
            size: 10,
          },
        ]
      : [
          {
            text: `Subtotal ${formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale)}`,
            size: 10,
          },
        ]),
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
      | 'taxRateBps'
      | 'commissionAmountMinor'
      | 'commissionNetMinor'
      | 'commissionVatMinor'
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
  const taxNote = bilingualTaxNotes(
    options?.snapshot
      ? { ...options.snapshot, currency: options.snapshot.currency || receipt.currency }
      : undefined,
    options?.watermark,
  );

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

function issuerLines(
  snapshot?: Pick<
    CommissionDocumentSnapshot,
    | 'issuerAddress'
    | 'issuerRegistration'
    | 'issuerTin'
    | 'issuerVatNumber'
    | 'taxConfigurationStatus'
  >,
): string[] {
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
    ...addressLines,
    `Company registration: ${registration}`,
    `TIN: ${tin}`,
    commissionIssuerVatLine({
      taxConfigurationStatus: snapshot?.taxConfigurationStatus ?? 'unconfigured',
      vatNumber,
      locale: 'en',
    }),
  ];
}

function invoiceStatusLabel(status: string): string {
  if (status === 'paid') return 'PAID';
  if (status === 'past_due') return 'PAST DUE';
  if (status === 'payment_processing') return 'PROCESSING';
  if (status === 'void' || status === 'cancelled') return 'VOID';
  return 'OPEN';
}

function invoicePaymentLines(snapshot: CommissionDocumentSnapshot): string[] {
  if (snapshot.status === 'paid') {
    return [
      'This invoice has been paid. No further payment is required.',
      'Commission payable to BridgeHive. Worker wages are paid by the organization.',
    ];
  }
  if (snapshot.collectionPolicy === 'charge_on_issue') {
    return [
      'Saved-card authorization: collection is scheduled when the invoice is issued.',
      'Open the invoice in BridgeHive to review the current payment status.',
    ];
  }
  return [
    'Pay this commission invoice in BridgeHive. Card payment only.',
    'Commission payable to BridgeHive. Worker wages are paid by the organization.',
  ];
}

export function commissionInvoicePdfLayout(
  snapshot: CommissionDocumentSnapshot,
  options?: { watermark?: 'sample' | 'test' | null; invoiceUrl?: string },
): CommissionPdfLayout {
  const locale: CommissionDocumentLocale = 'en';
  const hours = (snapshot.approvedMinutes / 60).toFixed(2);
  const taxNote = bilingualTaxNotes(snapshot, options?.watermark);
  const mark = documentWatermark(options?.watermark ?? null);
  const registered =
    snapshot.taxConfigurationStatus === 'registered_approved' &&
    snapshot.commissionNetMinor != null &&
    snapshot.commissionVatMinor != null;
  return {
    kind: 'invoice',
    watermark: mark,
    kicker: 'Healthcare workforce commission',
    titleEl: 'ΤΙΜΟΛΟΓΙΟ',
    titleEn: 'COMMISSION INVOICE',
    documentNumber: snapshot.invoiceNumber,
    issuerName: snapshot.issuerLegalName || COMMISSION_DOCUMENT_ISSUER.legalName,
    issuerLines: issuerLines(snapshot),
    meta: [
      { label: 'Invoice / Αριθμός', value: snapshot.invoiceNumber },
      { label: 'Issued / Έκδοση', value: formatDocumentDate(snapshot.issuedAt, locale) },
      { label: 'Due / Λήξη', value: formatDocumentDate(snapshot.dueAt, locale) },
      { label: 'Status / Κατάσταση', value: invoiceStatusLabel(snapshot.status) },
    ],
    parties: [
      {
        label: 'Bill to / Χρέωση σε',
        lines: [
          snapshot.workerBillingName,
          snapshot.billingEmail,
          'Worker commission account',
        ],
      },
      {
        label: 'Work reference / Εργασία',
        lines: [
          snapshot.organizationName || 'BridgeHive organization',
          snapshot.shiftTitle || snapshot.timesheetId,
          commissionBasisLabel(snapshot, locale),
        ],
      },
    ],
    tableHeaders: ['Description', 'Hours', 'Gross', 'Rate', 'Amount'],
    tableAlignRight: [1, 2, 3, 4],
    tableColumnWeights: [2.6, 0.7, 0.9, 0.7, 0.9],
    tableRows: [
      [
        'Commission for approved completed work',
        hours,
        formatDocumentMoney(snapshot.grossAmountMinor, snapshot.currency, locale),
        commissionRateLabel(snapshot.commissionRateBps),
        formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale),
      ],
    ],
    totals: [
      ...(registered
        ? [
            {
              label: 'Net commission',
              value: formatDocumentMoney(snapshot.commissionNetMinor ?? 0, snapshot.currency, locale),
            },
            {
              label: 'VAT',
              value: formatDocumentMoney(snapshot.commissionVatMinor ?? 0, snapshot.currency, locale),
            },
          ]
        : [
            {
              label: 'Subtotal',
              value: formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale),
            },
          ]),
      {
        label: snapshot.status === 'paid' ? 'Amount paid' : 'Amount due',
        value: formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale),
        emphasize: true,
      },
    ],
    notes: [
      ...taxNote,
      `View this invoice: ${options?.invoiceUrl ?? authenticatedInvoiceUrl(snapshot.invoiceId)}`,
    ],
    paymentTitle: snapshot.status === 'paid' ? 'Payment completed' : 'Payment details',
    paymentLines: invoicePaymentLines(snapshot),
    stamp: invoiceStatusLabel(snapshot.status),
    footer: [
      `${COMMISSION_DOCUMENT_SUPPORT_EMAIL}  ·  ${COMMISSION_DOCUMENT_WEBSITE.replace('https://', '')}`,
      'BridgeHive commission invoice. This document is not a wage statement.',
    ],
  };
}

export function commissionReceiptPdfLayout(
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
      | 'taxRateBps'
      | 'commissionAmountMinor'
      | 'commissionNetMinor'
      | 'commissionVatMinor'
    >;
  },
): CommissionPdfLayout {
  const locale: CommissionDocumentLocale = 'en';
  const method =
    receipt.cardBrand && receipt.cardLast4
      ? `${receipt.cardBrand} ending ${receipt.cardLast4}`
      : 'Card details unavailable';
  const taxNote = bilingualTaxNotes(
    options?.snapshot
      ? { ...options.snapshot, currency: options.snapshot.currency || receipt.currency }
      : undefined,
    options?.watermark,
  );
  const mark =
    options?.watermark === 'sample'
      ? 'SAMPLE — NOT A PAYMENT CONFIRMATION'
      : documentWatermark(options?.watermark ?? null);
  return {
    kind: 'receipt',
    watermark: mark,
    kicker: 'Commission payment confirmation',
    titleEl: 'ΑΠΟΔΕΙΞΗ',
    titleEn: 'PAYMENT RECEIPT',
    documentNumber: receipt.receiptNumber,
    issuerName: options?.snapshot?.issuerLegalName || COMMISSION_DOCUMENT_ISSUER.legalName,
    issuerLines: issuerLines(options?.snapshot),
    meta: [
      { label: 'Receipt / Απόδειξη', value: receipt.receiptNumber },
      { label: 'Invoice / Τιμολόγιο', value: receipt.invoiceNumber },
      { label: 'Paid on / Ημερομηνία', value: formatDocumentDate(receipt.paidAt, locale) },
      { label: 'Status / Κατάσταση', value: 'PAID' },
    ],
    parties: [
      {
        label: 'Received from / Από',
        lines: [receipt.workerBillingName, receipt.recipientEmail, 'Worker commission account'],
      },
      {
        label: 'Payment / Πληρωμή',
        lines: [method, `Reference ${receipt.paymentReference}`, 'Card payment to BridgeHive'],
      },
    ],
    tableHeaders: ['Description', 'Invoice', 'Method', 'Reference', 'Amount'],
    tableAlignRight: [4],
    tableColumnWeights: [2.1, 1.1, 1.3, 1.2, 0.9],
    tableRows: [
      [
        'Commission payment to BridgeHive',
        receipt.invoiceNumber,
        method,
        receipt.paymentReference,
        formatDocumentMoney(receipt.amountMinor, receipt.currency, locale),
      ],
    ],
    totals: [
      {
        label: 'Amount received',
        value: formatDocumentMoney(receipt.amountMinor, receipt.currency, locale),
        emphasize: true,
      },
    ],
    notes: [
      ...taxNote,
      "This receipt confirms the worker's commission payment to BridgeHive.",
      'It is not confirmation of a wage payment to the worker or a bank payout.',
    ],
    paymentTitle: 'PAYMENT COMPLETED',
    paymentLines: [
      'No further payment is required for this invoice.',
      `Paid on ${formatDocumentDate(receipt.paidAt, locale)} · ${method}`,
    ],
    stamp: 'PAID',
    footer: [
      `${COMMISSION_DOCUMENT_SUPPORT_EMAIL}  ·  ${COMMISSION_DOCUMENT_WEBSITE.replace('https://', '')}`,
      'BridgeHive payment receipt. This document is not a wage statement.',
    ],
  };
}

export async function renderCommissionInvoicePdf(
  snapshot: CommissionDocumentSnapshot,
  options?: { watermark?: 'sample' | 'test' | null; invoiceUrl?: string },
): Promise<Uint8Array> {
  return renderCommissionPdfLayout(commissionInvoicePdfLayout(snapshot, options));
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
      | 'taxRateBps'
      | 'commissionAmountMinor'
      | 'commissionNetMinor'
      | 'commissionVatMinor'
    >;
  },
): Promise<Uint8Array> {
  return renderCommissionPdfLayout(commissionReceiptPdfLayout(receipt, options));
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
