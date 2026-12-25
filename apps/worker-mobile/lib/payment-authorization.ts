import {
  COMMISSION_AUTO_CONSENT_POINTS_EN,
  COMMISSION_AUTO_CONSENT_SUMMARY_EN,
  WORKER_COMMISSION_AUTO_CONSENT_SCOPE,
  WORKER_COMMISSION_AUTO_CONSENT_VERSION,
} from '@bridge-hive/domain';

import { isSandboxPaymentsBuild } from '@/constants/stripe';
import { supabase } from '@/lib/supabase';

export type CommissionPaymentAuthorization = {
  consentVersion: string;
  scope: string;
  authorizedAt: string | null;
  revokedAt: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExpMonth: number | null;
  cardExpYear: number | null;
  hasActiveAuthorization: boolean;
};

export type SetupSheetBootstrap = {
  setupIntentClientSecret: string;
  setupIntentId: string;
  customerId: string;
  customerSessionClientSecret: string;
  publishableKeyMode: 'test' | 'live' | null;
  consentVersion: string;
  scope: string;
};

export const COMMISSION_AUTO_CONSENT_SUMMARY = COMMISSION_AUTO_CONSENT_SUMMARY_EN;
export const COMMISSION_AUTO_CONSENT_POINTS = COMMISSION_AUTO_CONSENT_POINTS_EN;

export async function getCommissionPaymentAuthorization(): Promise<{
  data: CommissionPaymentAuthorization | null;
  error?: string;
}> {
  // Soft until deferred migration is applied.
  const { data, error } = await supabase
    .from('worker_commission_payment_authorizations' as never)
    .select(
      'consent_version, scope, authorized_at, revoked_at, card_brand, card_last4, card_exp_month, card_exp_year, default_payment_method_id',
    )
    .eq('worker_id', (await supabase.auth.getUser()).data.user?.id ?? '')
    .maybeSingle();

  if (error) {
    if (/relation .* does not exist|Could not find|schema cache/i.test(error.message)) {
      return {
        data: {
          consentVersion: WORKER_COMMISSION_AUTO_CONSENT_VERSION,
          scope: WORKER_COMMISSION_AUTO_CONSENT_SCOPE,
          authorizedAt: null,
          revokedAt: null,
          cardBrand: null,
          cardLast4: null,
          cardExpMonth: null,
          cardExpYear: null,
          hasActiveAuthorization: false,
        },
      };
    }
    return { data: null, error: 'Could not load payment method.' };
  }

  const row = data as {
    consent_version: string;
    scope: string;
    authorized_at: string | null;
    revoked_at: string | null;
    card_brand: string | null;
    card_last4: string | null;
    card_exp_month: number | null;
    card_exp_year: number | null;
    default_payment_method_id: string | null;
  } | null;

  if (!row) {
    return {
      data: {
        consentVersion: WORKER_COMMISSION_AUTO_CONSENT_VERSION,
        scope: WORKER_COMMISSION_AUTO_CONSENT_SCOPE,
        authorizedAt: null,
        revokedAt: null,
        cardBrand: null,
        cardLast4: null,
        cardExpMonth: null,
        cardExpYear: null,
        hasActiveAuthorization: false,
      },
    };
  }

  return {
    data: {
      consentVersion: row.consent_version,
      scope: row.scope,
      authorizedAt: row.authorized_at,
      revokedAt: row.revoked_at,
      cardBrand: row.card_brand,
      cardLast4: row.card_last4,
      cardExpMonth: row.card_exp_month,
      cardExpYear: row.card_exp_year,
      hasActiveAuthorization:
        !row.revoked_at && Boolean(row.default_payment_method_id),
    },
  };
}

export async function startWorkerPaymentSetupSheet(): Promise<{
  data: SetupSheetBootstrap | null;
  error?: string;
}> {
  if (isSandboxPaymentsBuild()) {
    return {
      data: null,
      error: 'Card setup for automatic collection is available in the live payments lane.',
    };
  }

  const { data, error } = await supabase.functions.invoke(
    'create-worker-payment-setup-sheet',
    { body: {} },
  );

  if (error) {
    return {
      data: null,
      error: 'Card setup is temporarily unavailable. Please try again later.',
    };
  }

  const payload = data as {
    setupIntent?: string;
    setupIntentId?: string;
    customer?: string;
    customerSessionClientSecret?: string;
    publishableKeyMode?: 'test' | 'live';
    consentVersion?: string;
    scope?: string;
    error?: string;
    message?: string;
  } | null;

  if (
    payload?.setupIntent &&
    payload.setupIntentId &&
    payload.customer &&
    payload.customerSessionClientSecret
  ) {
    return {
      data: {
        setupIntentClientSecret: payload.setupIntent,
        setupIntentId: payload.setupIntentId,
        customerId: payload.customer,
        customerSessionClientSecret: payload.customerSessionClientSecret,
        publishableKeyMode: payload.publishableKeyMode ?? null,
        consentVersion: payload.consentVersion ?? WORKER_COMMISSION_AUTO_CONSENT_VERSION,
        scope: payload.scope ?? WORKER_COMMISSION_AUTO_CONSENT_SCOPE,
      },
    };
  }

  return {
    data: null,
    error: payload?.message ?? 'Card setup is temporarily unavailable.',
  };
}

export async function confirmWorkerPaymentAuthorization(input: {
  setupIntentId: string;
  authorize: boolean;
  consentVersion: string;
}): Promise<{ ok: boolean; error?: string; authorization?: CommissionPaymentAuthorization }> {
  const { data, error } = await supabase.functions.invoke(
    'confirm-worker-payment-authorization',
    {
      body: {
        setup_intent_id: input.setupIntentId,
        authorize: input.authorize,
        consent_version: input.consentVersion,
      },
    },
  );

  if (error) {
    return { ok: false, error: 'Could not save authorization. Please try again.' };
  }

  const payload = data as {
    ok?: boolean;
    error?: string;
    message?: string;
    authorization?: {
      consentVersion: string;
      scope: string;
      cardBrand: string | null;
      cardLast4: string | null;
      cardExpMonth: number | null;
      cardExpYear: number | null;
      authorizedAt: string | null;
    };
  } | null;

  if (!payload?.ok || !payload.authorization) {
    return {
      ok: false,
      error:
        payload?.message ??
        (payload?.error === 'authorization_required'
          ? 'You must expressly authorize automatic commission collection.'
          : 'Could not save authorization. Please try again.'),
    };
  }

  return {
    ok: true,
    authorization: {
      ...payload.authorization,
      revokedAt: null,
      hasActiveAuthorization: true,
    },
  };
}

export async function revokeWorkerPaymentAuthorization(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const { error } = await supabase.rpc(
    'revoke_worker_commission_payment_authorization' as never,
  );
  if (error) {
    if (/function .* does not exist|Could not find/i.test(error.message)) {
      return {
        ok: false,
        error: 'Payment authorization is not available on this environment yet.',
      };
    }
    return { ok: false, error: 'Could not withdraw authorization.' };
  }
  return { ok: true };
}

export function formatCardLabel(input: {
  cardBrand?: string | null;
  cardLast4?: string | null;
}): string {
  const brand = input.cardBrand
    ? input.cardBrand.charAt(0).toUpperCase() + input.cardBrand.slice(1)
    : 'Card';
  if (input.cardLast4) return `${brand} ···· ${input.cardLast4}`;
  return brand;
}
