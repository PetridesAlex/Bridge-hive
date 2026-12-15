/**
 * Hosted Checkout for commission invoices.
 *
 * `card` is the only payment method type. Apple Pay and Google Pay stay
 * available because Stripe presents them as card wallets, not as separate
 * method types. Link is a wallet and is turned off here so it does not
 * appear beside those two.
 */
export const checkoutCardWalletParams = {
  allowed_payment_method_types: ['card'],
  wallet_options: {
    link: { display: 'never' },
  },
} as const;

/** Checkout branding_settings needs this API version or later. */
export const CHECKOUT_API_VERSION = '2025-09-30.clover';

/** Black page. Stripe sets the summary type to white against this background. */
export const CHECKOUT_BACKGROUND_COLOR = '#000000';
export const CHECKOUT_BUTTON_COLOR = '#0B2A43';
/** Clean sans. Stripe applies one family to the page. */
export const CHECKOUT_FONT_FAMILY = 'inter';

const CHECKOUT_SUBMIT_MESSAGE = 'Commission only.';

/** Bump when the hosted summary changes, so an open session is not reused. */
export const CHECKOUT_PRESENTATION = 'summary-v7';

export function formatCheckoutMoney(amountMinor: number, currency: string): string {
  const code = (currency || 'EUR').toUpperCase();
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: code,
  }).format(amountMinor / 100);
}

export function formatCheckoutDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Nicosia',
  }).format(date);
}

export function checkoutInvoiceProduct(details: {
  invoiceNumber: string;
  ratePercent: string;
  grossLabel: string;
  issuedLabel: string;
  dueLabel: string;
}) {
  return {
    name: 'Commission',
    description: details.dueLabel ? `Due ${details.dueLabel}` : details.invoiceNumber,
  };
}

export function checkoutBrandingParams(logoFileId?: string | null) {
  return {
    branding_settings: {
      display_name: 'Bridge Hive',
      background_color: CHECKOUT_BACKGROUND_COLOR,
      button_color: CHECKOUT_BUTTON_COLOR,
      font_family: CHECKOUT_FONT_FAMILY,
      border_style: 'rounded',
      ...(logoFileId
        ? { logo: { type: 'file', file: logoFileId } }
        : {}),
    },
    custom_text: {
      submit: {
        message: CHECKOUT_SUBMIT_MESSAGE,
      },
    },
  };
}

export function checkoutSessionHasBridgeHiveBranding(session: {
  branding_settings?: {
    display_name?: string | null;
    background_color?: string | null;
    font_family?: string | null;
  } | null;
}): boolean {
  const brand = session.branding_settings;
  return (
    brand?.display_name === 'Bridge Hive' &&
    (brand.background_color ?? '').toLowerCase() ===
      CHECKOUT_BACKGROUND_COLOR.toLowerCase() &&
    brand.font_family === CHECKOUT_FONT_FAMILY
  );
}

export function checkoutSessionUsesCurrentPresentation(session: {
  metadata?: { bridge_hive_checkout_presentation?: string } | null;
}): boolean {
  return session.metadata?.bridge_hive_checkout_presentation === CHECKOUT_PRESENTATION;
}

export function checkoutSessionUsesCardWalletsOnly(
  paymentMethodTypes: readonly string[] | null | undefined,
): boolean {
  return (
    Array.isArray(paymentMethodTypes) &&
    paymentMethodTypes.length === 1 &&
    paymentMethodTypes[0] === 'card'
  );
}
