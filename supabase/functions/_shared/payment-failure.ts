/** Shared Stripe failure classification for webhooks and collectors. */

export type PaymentFailureClass =
  | 'hard_decline'
  | 'authentication_required'
  | 'processing'
  | 'canceled'
  | 'unknown';

export function classifyPaymentFailure(input: {
  intentStatus?: string | null;
  errorCode?: string | null;
  declineCode?: string | null;
}): PaymentFailureClass {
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

export function failureProviderDataFromPaymentIntent(pi: {
  status?: string | null;
  last_payment_error?: {
    code?: string | null;
    decline_code?: string | null;
    type?: string | null;
    message?: string | null;
  } | null;
}): Record<string, unknown> {
  const errorCode = pi.last_payment_error?.code ?? null;
  const declineCode = pi.last_payment_error?.decline_code ?? null;
  const intentStatus = pi.status ?? null;
  const failureClass = classifyPaymentFailure({
    intentStatus,
    errorCode,
    declineCode,
  });
  return {
    failure_class: failureClass,
    intent_status: intentStatus,
    error_code: errorCode,
    decline_code: declineCode,
    error_type: pi.last_payment_error?.type ?? null,
    // Never log full Stripe error messages that may contain PAN fragments.
  };
}
