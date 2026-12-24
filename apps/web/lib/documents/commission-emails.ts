import {
  COMMISSION_DOCUMENT_ISSUER,
  COMMISSION_DOCUMENT_SUPPORT_EMAIL,
  COMMISSION_DOCUMENT_WEBSITE,
  authenticatedInvoiceUrl,
  commissionDocumentTaxNotice,
  formatDocumentDate,
  formatDocumentMoney,
  invoiceEmailPaymentParagraph,
  type CommissionDocumentLocale,
  type CommissionDocumentSnapshot,
  type CommissionReceiptRecord,
} from '@bridge-hive/domain';

export type CommissionEmailMessage = {
  subject: string;
  html: string;
  text: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layout(input: {
  locale: CommissionDocumentLocale;
  greeting: string;
  intro: string;
  rows: Array<[string, string]>;
  paragraph: string;
  buttonLabel: string;
  buttonUrl: string;
  closing: string;
}): { html: string; text: string } {
  const rowsHtml = input.rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#5F6F79;">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;color:#0B2A43;font-weight:600;">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  const html = `<!DOCTYPE html>
<html lang="${input.locale}">
  <body style="margin:0;background:#F5F7F8;font-family:Arial,sans-serif;color:#102331;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F7F8;padding:24px 0;">
      <tr><td align="center">
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="background:#ffffff;border-radius:16px;padding:28px;">
          <tr><td style="padding-bottom:8px;">
            <img src="https://bridgehive.app/brand/bridge-hive-logo-v2-180.png" width="44" height="44" alt="BridgeHive" style="display:block;border:0;border-radius:10px;" />
          </td></tr>
          <tr><td style="font-size:13px;letter-spacing:0.08em;color:#087F8C;font-weight:700;">BRIDGEHIVE</td></tr>
          <tr><td style="padding-top:16px;font-size:16px;">${escapeHtml(input.greeting)}</td></tr>
          <tr><td style="padding-top:12px;font-size:15px;line-height:1.5;">${escapeHtml(input.intro)}</td></tr>
          <tr><td style="padding-top:16px;"><table role="presentation" width="100%">${rowsHtml}</table></td></tr>
          <tr><td style="padding-top:16px;font-size:15px;line-height:1.5;">${escapeHtml(input.paragraph)}</td></tr>
          <tr><td style="padding-top:20px;">
            <a href="${escapeHtml(input.buttonUrl)}" style="display:inline-block;background:#0B2A43;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;">${escapeHtml(input.buttonLabel)}</a>
          </td></tr>
          <tr><td style="padding-top:20px;font-size:14px;line-height:1.5;color:#5F6F79;">${escapeHtml(input.closing)}</td></tr>
          <tr><td style="padding-top:16px;font-size:13px;color:#087F8C;">${escapeHtml(COMMISSION_DOCUMENT_SUPPORT_EMAIL)}</td></tr>
          <tr><td style="padding-top:8px;font-size:12px;color:#5F6F79;">BridgeHive · ${escapeHtml(COMMISSION_DOCUMENT_ISSUER.legalName)}</td></tr>
          <tr><td style="padding-top:4px;font-size:12px;color:#5F6F79;">${COMMISSION_DOCUMENT_ISSUER.addressLines.map((line) => escapeHtml(line)).join('<br/>')}</td></tr>
          <tr><td style="padding-top:4px;font-size:12px;color:#5F6F79;">Company registration ${escapeHtml(COMMISSION_DOCUMENT_ISSUER.registrationNumber)} · TIN ${escapeHtml(COMMISSION_DOCUMENT_ISSUER.tin)}</td></tr>
          <tr><td style="padding-top:4px;font-size:12px;color:#5F6F79;">${escapeHtml(COMMISSION_DOCUMENT_WEBSITE.replace('https://', ''))}</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  const text = [
    input.greeting,
    '',
    input.intro,
    '',
    ...input.rows.map(([label, value]) => `${label}: ${value}`),
    '',
    input.paragraph,
    '',
    `${input.buttonLabel}: ${input.buttonUrl}`,
    '',
    input.closing,
    COMMISSION_DOCUMENT_SUPPORT_EMAIL,
    `BridgeHive · ${COMMISSION_DOCUMENT_ISSUER.legalName}`,
    ...COMMISSION_DOCUMENT_ISSUER.addressLines,
    `Company registration ${COMMISSION_DOCUMENT_ISSUER.registrationNumber} · TIN ${COMMISSION_DOCUMENT_ISSUER.tin}`,
    COMMISSION_DOCUMENT_WEBSITE.replace('https://', ''),
  ].join('\n');

  return { html, text };
}

export function buildCommissionInvoiceIssuedEmail(input: {
  snapshot: CommissionDocumentSnapshot;
  locale: CommissionDocumentLocale;
  firstName: string;
  webOrigin?: string;
}): CommissionEmailMessage {
  const { snapshot, locale } = input;
  const url = authenticatedInvoiceUrl(snapshot.invoiceId, input.webOrigin);
  const paid = snapshot.status === 'paid';
  const taxNotice = commissionDocumentTaxNotice({
    taxConfigurationStatus: snapshot.taxConfigurationStatus,
    taxLines: snapshot.taxLines,
    currency: snapshot.currency,
    locale,
    vatRateBps: snapshot.taxRateBps,
    commissionAmountMinor: snapshot.commissionAmountMinor,
    commissionNetMinor: snapshot.commissionNetMinor,
    commissionVatMinor: snapshot.commissionVatMinor,
  }).join(' ');
  const subject =
    locale === 'el'
      ? `BridgeHive — Τιμολόγιο προμήθειας ${snapshot.invoiceNumber}`
      : `BridgeHive — Commission invoice ${snapshot.invoiceNumber}`;
  const copy = layout({
    locale,
    greeting: locale === 'el' ? `Γεια σας ${input.firstName},` : `Hello ${input.firstName},`,
    intro:
      locale === 'el'
        ? 'Το τιμολόγιο προμήθειας για εγκεκριμένη ολοκληρωμένη εργασία είναι διαθέσιμο.'
        : 'Your commission invoice for approved completed work is available.',
    rows: [
      [locale === 'el' ? 'Τιμολόγιο' : 'Invoice', snapshot.invoiceNumber],
      [
        locale === 'el' ? 'Ποσό προμήθειας' : 'Commission amount',
        formatDocumentMoney(snapshot.commissionAmountMinor, snapshot.currency, locale),
      ],
      [locale === 'el' ? 'Έκδοση' : 'Issued', formatDocumentDate(snapshot.issuedAt, locale)],
      [locale === 'el' ? 'Λήξη' : 'Due', formatDocumentDate(snapshot.dueAt, locale)],
      [locale === 'el' ? 'ΦΠΑ' : 'VAT treatment', taxNotice],
    ],
    paragraph: invoiceEmailPaymentParagraph({
      status: snapshot.status,
      collectionPolicy: snapshot.collectionPolicy,
      locale,
    }),
    buttonLabel: locale === 'el' ? 'Προβολή τιμολογίου' : 'View invoice',
    buttonUrl: url,
    closing:
      locale === 'el'
        ? `Το PDF του τιμολογίου επισυνάπτεται. Μπορείτε επίσης να το κατεβάσετε από τον λογαριασμό σας στο BridgeHive.${paid ? '' : ''} Για ερωτήσεις, επικοινωνήστε στο ${COMMISSION_DOCUMENT_SUPPORT_EMAIL}.`
        : `Your invoice PDF is attached. You can also download it from your BridgeHive account. For questions, contact ${COMMISSION_DOCUMENT_SUPPORT_EMAIL}.`,
  });
  return { subject, ...copy };
}

export function buildCommissionPaymentCompletedEmail(input: {
  snapshot: CommissionDocumentSnapshot;
  receipt: CommissionReceiptRecord;
  locale: CommissionDocumentLocale;
  firstName: string;
  webOrigin?: string;
}): CommissionEmailMessage {
  const { snapshot, receipt, locale } = input;
  const url = authenticatedInvoiceUrl(snapshot.invoiceId, input.webOrigin);
  const taxNotice = commissionDocumentTaxNotice({
    taxConfigurationStatus: snapshot.taxConfigurationStatus,
    taxLines: snapshot.taxLines,
    currency: snapshot.currency,
    locale,
    vatRateBps: snapshot.taxRateBps,
    commissionAmountMinor: snapshot.commissionAmountMinor,
    commissionNetMinor: snapshot.commissionNetMinor,
    commissionVatMinor: snapshot.commissionVatMinor,
  }).join(' ');
  const method =
    receipt.cardBrand && receipt.cardLast4
      ? `${receipt.cardBrand} ···· ${receipt.cardLast4}`
      : locale === 'el'
        ? 'Μη διαθέσιμο'
        : 'Unavailable';
  const subject =
    locale === 'el'
      ? `BridgeHive — Η πληρωμή ολοκληρώθηκε για ${snapshot.invoiceNumber}`
      : `BridgeHive — Payment completed for ${snapshot.invoiceNumber}`;
  const copy = layout({
    locale,
    greeting: locale === 'el' ? `Γεια σας ${input.firstName},` : `Hello ${input.firstName},`,
    intro:
      locale === 'el'
        ? 'Η πληρωμή προμήθειας προς τη BridgeHive ολοκληρώθηκε επιτυχώς.'
        : 'Your commission payment to BridgeHive has completed successfully.',
    rows: [
      [locale === 'el' ? 'Τιμολόγιο' : 'Invoice', snapshot.invoiceNumber],
      [
        locale === 'el' ? 'Ποσό πληρωμής' : 'Amount paid',
        formatDocumentMoney(receipt.amountMinor, receipt.currency, locale),
      ],
      [locale === 'el' ? 'Ημερομηνία πληρωμής' : 'Payment date', formatDocumentDate(receipt.paidAt, locale)],
      [locale === 'el' ? 'Τρόπος πληρωμής' : 'Payment method', method],
      [locale === 'el' ? 'Απόδειξη' : 'Receipt', receipt.receiptNumber],
      [locale === 'el' ? 'ΦΠΑ' : 'VAT treatment', taxNotice],
    ],
    paragraph:
      locale === 'el'
        ? 'Δεν απαιτείται άλλη πληρωμή για αυτό το τιμολόγιο. Η απόδειξη και το τιμολόγιο είναι διαθέσιμα παρακάτω και στον λογαριασμό σας στο BridgeHive.'
        : 'No further payment is required for this invoice. Your payment receipt and invoice are available below and in your BridgeHive account.',
    buttonLabel: locale === 'el' ? 'Προβολή τιμολογίου και απόδειξης' : 'View invoice and receipt',
    buttonUrl: url,
    closing:
      locale === 'el'
        ? `Συνημμένα: PDF τιμολογίου προμήθειας και PDF απόδειξης πληρωμής. Για ερωτήσεις, επικοινωνήστε στο ${COMMISSION_DOCUMENT_SUPPORT_EMAIL}.`
        : `Attachments: commission invoice PDF and payment receipt PDF. For questions, contact ${COMMISSION_DOCUMENT_SUPPORT_EMAIL}.`,
  });
  return { subject, ...copy };
}
