// create-worker-payment-setup-sheet
// SetupIntent + Customer Session for saving a card for future commission collection.
// Does NOT charge. Consent is recorded separately after the worker confirms the sheet
// and expressly authorizes automatic collection.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import Stripe from 'https://esm.sh/stripe@17.5.0?target=deno';
import { resolveLiveStripeMode } from '../_shared/stripe-mode.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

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
      return json(
        {
          error: 'payment_unavailable',
          message: 'Payment method setup is temporarily unavailable.',
        },
        503,
      );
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

    const { data: profile } = await supabase
      .from('worker_profiles')
      .select('is_app_review_demo')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profile?.is_app_review_demo === true) {
      return json(
        {
          error: 'app_review_demo_forbidden',
          message: 'Demonstration accounts cannot save live payment methods.',
        },
        403,
      );
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: '2024-11-20.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });

    const { data: existingAuth } = await supabase
      .from('worker_commission_payment_authorizations')
      .select('stripe_customer_id')
      .eq('worker_id', user.id)
      .maybeSingle();

    let customerId = existingAuth?.stripe_customer_id as string | null;
    if (!customerId) {
      const { data: invoiceCustomer } = await supabase
        .from('worker_commission_invoices')
        .select('stripe_customer_id')
        .eq('worker_id', user.id)
        .not('stripe_customer_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      customerId = invoiceCustomer?.stripe_customer_id ?? null;
    }

    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          email: user.email ?? undefined,
          metadata: { bridge_hive_worker_id: user.id },
        },
        { idempotencyKey: `worker-customer-${user.id}` },
      );
      customerId = customer.id;
    }

    // Reuse only an unfinished SetupIntent. A permanent idempotency key returns the
    // already-succeeded intent and PaymentSheet cannot save a replacement card.
    const existingIntents = await stripe.setupIntents.list({
      customer: customerId,
      limit: 10,
    });
    const reusable = existingIntents.data.find(
      (intent) =>
        intent.metadata?.bridge_hive_worker_id === user.id &&
        intent.metadata?.bridge_hive_purpose === 'commission_auto_collect' &&
        Boolean(intent.client_secret) &&
        (intent.status === 'requires_payment_method' ||
          intent.status === 'requires_confirmation' ||
          intent.status === 'requires_action'),
    );

    const setupIntent =
      reusable ??
      (await stripe.setupIntents.create({
        customer: customerId,
        usage: 'off_session',
        // Card only for commission auto-collect; omit dynamic methods that cannot be reused off-session.
        payment_method_types: ['card'],
        metadata: {
          bridge_hive_worker_id: user.id,
          bridge_hive_purpose: 'commission_auto_collect',
          bridge_hive_stripe_mode: mode,
          bridge_hive_lane: 'live',
        },
      }));

    if (!setupIntent.client_secret) {
      return json({ error: 'setup_sheet_unavailable' }, 502);
    }

    const session = await stripe.customerSessions.create({
      customer: customerId,
      components: {
        mobile_payment_element: {
          enabled: true,
          features: {
            payment_method_redisplay: 'enabled',
            payment_method_save: 'enabled',
            payment_method_remove: 'enabled',
          },
        },
      },
    });

    return json({
      setupIntent: setupIntent.client_secret,
      setupIntentId: setupIntent.id,
      customer: customerId,
      customerSessionClientSecret: session.client_secret,
      publishableKeyMode: mode,
      lane: 'live',
      consentVersion: 'commission-auto-v1',
      scope: 'bridge_hive_commission_invoices',
    });
  } catch (err) {
    const e = err as { type?: string; code?: string; message?: string };
    console.error(
      'create-worker-payment-setup-sheet error',
      JSON.stringify({ type: e?.type, code: e?.code, message: e?.message }),
    );
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
