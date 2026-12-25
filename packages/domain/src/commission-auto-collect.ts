/**
 * Automatic commission collection + manual recovery — domain helpers.
 *
 * Auto-collection stays disabled until product activation. These helpers map
 * Stripe failure classifications onto worker-facing recovery actions without
 * inventing new invoice status enums.
 */

/** Bump when consent copy or collection timing terms change. */
export const WORKER_COMMISSION_AUTO_CONSENT_VERSION = 'commission-auto-v1';

export const WORKER_COMMISSION_AUTO_CONSENT_SCOPE =
  'bridge_hive_commission_invoices' as const;

/**
 * Product policy requested for activation: charge when the invoice is issued.
 * Kept as a named constant so UI/terms stay aligned; due date remains 10 days.
 */
export const WORKER_COMMISSION_COLLECTION_POLICY = 'charge_on_issue' as const;

/** Feature remains off in source until Live activation is approved. */
export const WORKER_COMMISSION_AUTO_COLLECT_ENABLED_DEFAULT = false;

export type InvoicePaymentFailureClass =
  | 'hard_decline'
  | 'authentication_required'
  | 'processing'
  | 'canceled'
  | 'unknown';

export type InvoicePaymentRecoveryAction =
  | 'pay'
  | 'retry'
  | 'complete_authentication'
  | 'update_card'
  | 'processing'
  | 'paid'
  | 'none';

export type InvoicePaymentRecoveryPresentation = {
  action: InvoicePaymentRecoveryAction;
  title: string;
  body: string;
  ctaLabel: string | null;
};

const RECOVERY_COPY = {
  hard_decline: {
    title: 'Automatic payment was unsuccessful',
    body: 'Open this invoice to retry with your saved card or choose another card.',
  },
  authentication_required: {
    title: 'Bank confirmation needed',
    body: 'Your bank needs you to confirm this payment. Open the invoice and select Complete payment.',
  },
  processing: {
    title: 'We are checking this payment',
    body: 'Please wait before trying again.',
  },
} as const;

/**
 * Maps Stripe PaymentIntent last_payment_error / status onto a safe class.
 * Network timeouts stay `unknown` — never treat as a confirmed decline.
 */
export function classifyInvoicePaymentFailure(input: {
  intentStatus?: string | null;
  errorCode?: string | null;
  declineCode?: string | null;
}): InvoicePaymentFailureClass {
  const status = (input.intentStatus ?? '').toLowerCase();
  const code = (input.errorCode ?? '').toLowerCase();
  const decline = (input.declineCode ?? '').toLowerCase();

  if (status === 'processing') return 'processing';
  if (status === 'canceled') return 'canceled';

  if (
    code === 'authentication_required' ||
    decline === 'authentication_required' ||
    status === 'requires_action'
  ) {
    return 'authentication_required';
  }

  if (
    code === 'card_declined' ||
    code === 'expired_card' ||
    code === 'incorrect_cvc' ||
    code === 'incorrect_number' ||
    code === 'insufficient_funds' ||
    decline === 'generic_decline' ||
    decline === 'insufficient_funds' ||
    decline === 'lost_card' ||
    decline === 'stolen_card' ||
    decline === 'do_not_honor' ||
    status === 'requires_payment_method'
  ) {
    return 'hard_decline';
  }

  return 'unknown';
}

export function resolveInvoicePaymentRecovery(input: {
  invoiceStatus: string;
  failureClass?: InvoicePaymentFailureClass | null;
  amountLabel: string;
  cardUnusable?: boolean;
}): InvoicePaymentRecoveryPresentation {
  const status = input.invoiceStatus;

  if (status === 'paid') {
    return {
      action: 'paid',
      title: 'Paid',
      body: 'This commission invoice is settled. Your receipt is available below.',
      ctaLabel: 'View receipt',
    };
  }

  if (status === 'void' || status === 'uncollectible' || status === 'draft') {
    return {
      action: 'none',
      title: 'Not payable',
      body: 'This invoice cannot be paid.',
      ctaLabel: null,
    };
  }

  if (input.failureClass === 'processing' || status === 'payment_processing') {
    if (input.failureClass === 'processing') {
      return {
        action: 'processing',
        title: RECOVERY_COPY.processing.title,
        body: RECOVERY_COPY.processing.body,
        ctaLabel: null,
      };
    }
  }

  if (input.cardUnusable) {
    return {
      action: 'update_card',
      title: 'Update your card',
      body: 'Your saved card cannot be used for this payment. Update your card or choose another one.',
      ctaLabel: 'Update card',
    };
  }

  if (input.failureClass === 'authentication_required') {
    return {
      action: 'complete_authentication',
      title: RECOVERY_COPY.authentication_required.title,
      body: RECOVERY_COPY.authentication_required.body,
      ctaLabel: 'Complete payment',
    };
  }

  if (input.failureClass === 'hard_decline') {
    return {
      action: 'retry',
      title: RECOVERY_COPY.hard_decline.title,
      body: RECOVERY_COPY.hard_decline.body,
      ctaLabel: `Try payment again · ${input.amountLabel}`,
    };
  }

  return {
    action: 'pay',
    title: 'Pay commission invoice',
    body: 'Review the amount and due date, then pay with your card.',
    ctaLabel: `Pay invoice · ${input.amountLabel}`,
  };
}

export const COMMISSION_AUTO_CONSENT_POINTS_EN = [
  'Bridge Hive charges a 17% platform commission on approved completed work.',
  'When a commission invoice is issued, Bridge Hive may collect the exact invoice amount using your saved card.',
  'The invoice due date remains 10 calendar days from issue. A failed automatic attempt does not create a second invoice.',
  'You can update or remove your card, withdraw authorization for future automatic collection, and always pay manually from the invoice.',
  'Withdrawing authorization does not cancel amounts you already owe.',
] as const;

export const COMMISSION_AUTO_CONSENT_SUMMARY_EN =
  COMMISSION_AUTO_CONSENT_POINTS_EN.join(' ');

export const PAYMENT_METHOD_REQUIRED_CLAIM_MESSAGE =
  'Save a card and authorize automatic commission collection before accepting new shifts.';

export type PaymentAttemptCoordination = {
  /** Automatic collection must never proceed without a durable lease RPC. */
  requiresDurableLease: boolean;
  leaseRpcAvailable: boolean;
  hasActiveLease: boolean;
  leaseMode?: 'manual' | 'automatic' | null;
  intentStatus?: string | null;
};

/**
 * Automatic collection fails closed when the lease migration is missing.
 * Manual PaymentSheet may still run (existing production path) but should
 * prefer the lease when available.
 */
export function canStartAutomaticCollectionAttempt(
  input: PaymentAttemptCoordination,
): { ok: true } | { ok: false; reason: string } {
  if (!input.leaseRpcAvailable) {
    return { ok: false, reason: 'lease_rpc_unavailable' };
  }
  if (input.hasActiveLease) {
    return { ok: false, reason: 'attempt_in_flight' };
  }
  const status = (input.intentStatus ?? '').toLowerCase();
  if (status === 'succeeded' || status === 'processing') {
    return { ok: false, reason: 'intent_needs_reconciliation' };
  }
  return { ok: true };
}

export function canStartManualPaymentAttempt(
  input: PaymentAttemptCoordination,
): { ok: true } | { ok: false; reason: string } {
  if (input.leaseRpcAvailable && input.hasActiveLease) {
    return { ok: false, reason: 'attempt_in_flight' };
  }
  const status = (input.intentStatus ?? '').toLowerCase();
  if (status === 'succeeded' || status === 'processing') {
    return { ok: false, reason: 'intent_needs_reconciliation' };
  }
  return { ok: true };
}

/** Settled invoices must ignore later failure / refund events for status. */
export function invoiceStatusAllowsFailureReopen(status: string): boolean {
  return status === 'payment_processing';
}

export function invoiceStatusAllowsPaidTransition(status: string): boolean {
  return status === 'open' || status === 'payment_processing' || status === 'past_due';
}

export function buildPaymentFailedNotification(input: {
  invoiceNumber: string;
  failureClass: InvoicePaymentFailureClass;
}): { type: string; title: string; body: string; dedupeHours: number } {
  if (input.failureClass === 'authentication_required') {
    return {
      type: 'payment_failed_authentication',
      title: 'Bank confirmation needed',
      body: `Your bank needs you to confirm payment for invoice ${input.invoiceNumber}. Open the invoice and select Complete payment.`,
      dedupeHours: 6,
    };
  }
  if (input.failureClass === 'hard_decline') {
    return {
      type: 'payment_failed_decline',
      title: 'Automatic payment was unsuccessful',
      body: `Automatic payment for invoice ${input.invoiceNumber} was unsuccessful. Open this invoice to retry with your saved card or choose another card.`,
      dedupeHours: 6,
    };
  }
  if (input.failureClass === 'processing') {
    return {
      type: 'payment_processing',
      title: 'We are checking this payment',
      body: `We are checking payment for invoice ${input.invoiceNumber}. Please wait before trying again.`,
      dedupeHours: 2,
    };
  }
  return {
    type: 'payment_failed',
    title: 'Payment not completed',
    body: `Payment for invoice ${input.invoiceNumber} was not completed. You can try again.`,
    dedupeHours: 6,
  };
}

export function failureClassFromProviderData(
  providerData: Record<string, unknown> | null | undefined,
): InvoicePaymentFailureClass {
  if (!providerData) return 'unknown';
  const explicit = providerData.failure_class;
  if (
    explicit === 'hard_decline' ||
    explicit === 'authentication_required' ||
    explicit === 'processing' ||
    explicit === 'canceled' ||
    explicit === 'unknown'
  ) {
    return explicit;
  }
  return classifyInvoicePaymentFailure({
    intentStatus:
      typeof providerData.intent_status === 'string'
        ? providerData.intent_status
        : null,
    errorCode:
      typeof providerData.error_code === 'string' ? providerData.error_code : null,
    declineCode:
      typeof providerData.decline_code === 'string'
        ? providerData.decline_code
        : null,
  });
}

/** Collection policy for a newly issued invoice — never rewrite existing rows. */
export function collectionPolicyForNewInvoice(input: {
  hasActiveAuthorization: boolean;
}): 'charge_on_issue' | 'manual' {
  return input.hasActiveAuthorization ? 'charge_on_issue' : 'manual';
}
