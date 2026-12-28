// confirm-worker-payment-authorization
// After SetupIntent succeeds, verify the PaymentMethod belongs to the worker's
// Customer, then record explicit consent (version + scope). Saving a card alone
// is not enough — the client must also send authorize: true.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import Stripe from 'https://esm.sh/stripe@17.5.0?target=deno';
import { resolveLiveStripeMode } from '../_shared/stripe-mode.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

const CONSENT_VERSION = 'commission-auto-v1';
const CONSENT_SCOPE = 'bridge_hive_commission_invoices';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')?.trim() ?? '';
    const mode = resolveLiveStripeMode({
      STRIPE_SECRET_KEY: stripeKey,
      STRIPE_MODE: Deno.env.get('STRIPE_MODE'),
    });
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ error: 'unauthorized' }, 401);
    }
    if (!mode) {
      return json({ error: 'payment_unavailable' }, 503);
    }

    const supabase = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return json({ error: 'unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const setupIntentId =
      typeof body?.setup_intent_id === 'string' ? body.setup_intent_id : null;
    const authorize = body?.authorize === true;
    const consentVersion =
      typeof body?.consent_version === 'string' ? body.consent_version : null;

    if (!authorize) {
      return json(
        {
          error: 'authorization_required',
          message:
            'Saving a card is not enough. You must expressly authorize automatic commission collection.',
        },
        400,
      );
    }

    if (consentVersion !== CONSENT_VERSION) {
      return json({ error: 'consent_version_mismatch' }, 400);
    }

    if (!setupIntentId) {
      return json({ error: 'setup_intent_required' }, 400);
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: '2024-11-20.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });

    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
    if (setupIntent.status !== 'succeeded') {
      return json({ error: 'setup_not_succeeded' }, 400);
    }
    if (setupIntent.metadata?.bridge_hive_worker_id !== user.id) {
      return json({ error: 'setup_worker_mismatch' }, 403);
    }

    const paymentMethodId =
      typeof setupIntent.payment_method === 'string'
        ? setupIntent.payment_method
        : setupIntent.payment_method?.id;
    const customerId =
      typeof setupIntent.customer === 'string'
        ? setupIntent.customer
        : setupIntent.customer?.id;

    if (!paymentMethodId || !customerId) {
      return json({ error: 'payment_method_missing' }, 400);
    }

    const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
    if (paymentMethod.customer !== customerId) {
      return json({ error: 'payment_method_customer_mismatch' }, 400);
    }

    const card = paymentMethod.card;
    const { data, error } = await supabase.rpc(
      'record_worker_commission_payment_authorization',
      {
        p_consent_version: CONSENT_VERSION,
        p_scope: CONSENT_SCOPE,
        p_stripe_customer_id: customerId,
        p_payment_method_id: paymentMethodId,
        p_card_brand: card?.brand ?? null,
        p_card_last4: card?.last4 ?? null,
        p_card_exp_month: card?.exp_month ?? null,
        p_card_exp_year: card?.exp_year ?? null,
      },
    );

    if (error) {
      console.error('record authorization failed', error.message);
      return json({ error: 'authorization_record_failed' }, 500);
    }

    return json({
      ok: true,
      authorization: {
        consentVersion: CONSENT_VERSION,
        scope: CONSENT_SCOPE,
        cardBrand: card?.brand ?? null,
        cardLast4: card?.last4 ?? null,
        cardExpMonth: card?.exp_month ?? null,
        cardExpYear: card?.exp_year ?? null,
        authorizedAt: data?.authorized_at ?? null,
      },
    });
  } catch (err) {
    const e = err as { message?: string };
    console.error('confirm-worker-payment-authorization error', e?.message);
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
