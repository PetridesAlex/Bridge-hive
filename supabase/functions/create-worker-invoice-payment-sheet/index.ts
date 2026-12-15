// create-worker-invoice-payment-sheet
// Live PaymentSheet for one worker commission invoice.
// Client may send only { invoice_id }. Amount/currency/ownership are server-derived.
// Uses STRIPE_SECRET_KEY only. Paid state is applied by stripe-webhook, never here.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import Stripe from 'https://esm.sh/stripe@17.5.0?target=deno';
import {
  paymentIntentIdempotencyKey,
  resolveLiveStripeMode,
} from '../_shared/stripe-mode.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

const REUSABLE_INTENT_STATUSES = new Set([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')?.trim() ?? '';
    const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim() ?? '';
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

    // Fail closed: without the webhook secret a payment could never be applied.
    if (!mode || !webhookSecret) {
      return json(
        {
          error: 'payment_unavailable',
          message: 'Payment is temporarily unavailable. Please try again later.',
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
          message: 'Demonstration accounts cannot start live payments.',
        },
        403,
      );
    }

    const body = await req.json().catch(() => ({}));

    if (body?.amount !== undefined || body?.currency !== undefined) {
      return json({ error: 'client_amount_rejected' }, 400);
    }

    const invoiceId = typeof body?.invoice_id === 'string' ? body.invoice_id : null;
    if (!invoiceId) {
      return json({ error: 'invoice_required' }, 400);
    }

    const { data: invoice, error: invoiceError } = await supabase
      .from('worker_commission_invoices')
      .select(
        'id, invoice_number, worker_id, status, currency, commission_amount_minor, commission_rate_bps, stripe_customer_id, stripe_payment_intent_id',
      )
      .eq('id', invoiceId)
      .eq('worker_id', user.id)
      .maybeSingle();

    if (invoiceError || !invoice) {
      return json({ error: 'invoice_not_found' }, 404);
    }

    if (!['open', 'past_due', 'payment_processing'].includes(invoice.status)) {
      return json({ error: 'invoice_not_payable' }, 400);
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: '2024-11-20.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });

    const amount = invoice.commission_amount_minor as number;
    const currency = String(invoice.currency).toLowerCase();

    let customerId = invoice.stripe_customer_id as string | null;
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

    // Reuse an unfinished intent for this invoice so repeat taps never create a second charge.
    const known = await findReusableIntent(stripe, invoice.id, invoice.stripe_payment_intent_id);
    if (known.inFlight) {
      return json(
        {
          error: 'payment_unavailable',
          message:
            'A payment for this invoice is already being processed. It will show as paid shortly.',
        },
        409,
      );
    }
    if (
      known.reusable &&
      known.reusable.client_secret &&
      known.reusable.amount === amount &&
      known.reusable.currency === currency
    ) {
      const reuseCustomer =
        typeof known.reusable.customer === 'string' ? known.reusable.customer : customerId;
      return json({
        paymentIntent: known.reusable.client_secret,
        paymentIntentId: known.reusable.id,
        customer: reuseCustomer,
        customerSessionClientSecret: await customerSessionSecret(stripe, reuseCustomer),
        reused: true,
        publishableKeyMode: mode,
        lane: 'live',
        receiptLabel: null,
      });
    }

    const rateBps =
      typeof invoice.commission_rate_bps === 'number'
        ? invoice.commission_rate_bps
        : 1700;
    const ratePercent = (rateBps / 100).toFixed(rateBps % 100 === 0 ? 0 : 2);

    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency,
        customer: customerId,
        // Card only (Apple Pay / Google Pay ride on card), matching hosted Checkout.
        payment_method_types: ['card'],
        receipt_email: user.email ?? undefined,
        description: `Bridge Hive commission ${invoice.invoice_number} — ${ratePercent}%`,
        metadata: {
          bridge_hive_invoice_id: invoice.id,
          bridge_hive_worker_id: user.id,
          bridge_hive_invoice_number: invoice.invoice_number,
          bridge_hive_stripe_mode: mode,
          bridge_hive_lane: 'live',
        },
      },
      {
        idempotencyKey: paymentIntentIdempotencyKey(
          invoice.id,
          known.latestId,
          known.latestStatus,
          'invoice-pi-card',
        ),
      },
    );

    if (!paymentIntent.client_secret) {
      return json({ error: 'payment_sheet_unavailable' }, 502);
    }

    return json({
      paymentIntent: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      customer: customerId,
      customerSessionClientSecret: await customerSessionSecret(stripe, customerId),
      reused: false,
      publishableKeyMode: mode,
      lane: 'live',
      receiptLabel: null,
    });
  } catch (err) {
    const e = err as { type?: string; code?: string; param?: string; message?: string };
    console.error(
      'create-worker-invoice-payment-sheet error',
      JSON.stringify({ type: e?.type, code: e?.code, param: e?.param, message: e?.message }),
    );
    return json({ error: 'internal_error' }, 500);
  }
});

async function findReusableIntent(
  stripe: Stripe,
  invoiceId: string,
  storedIntentId: string | null,
): Promise<{
  reusable: Stripe.PaymentIntent | null;
  inFlight: boolean;
  latestId: string | null;
  latestStatus: string | null;
}> {
  const candidates: Stripe.PaymentIntent[] = [];
  if (storedIntentId) {
    try {
      candidates.push(await stripe.paymentIntents.retrieve(storedIntentId));
    } catch {
      // Stored id from another mode or deleted; fall through to search.
    }
  }
  try {
    const found = await stripe.paymentIntents.search({
      query: `metadata['bridge_hive_invoice_id']:'${invoiceId}'`,
      limit: 10,
    });
    candidates.push(...found.data);
  } catch {
    // Search is best-effort; the idempotency key still guards repeat taps.
  }

  candidates.sort((a, b) => b.created - a.created);
  const latest = candidates[0] ?? null;
  // Checkout-created intents can only be confirmed inside Checkout, so only reuse our own.
  const reusable =
    candidates.find(
      (pi) =>
        pi.metadata?.bridge_hive_lane === 'live' && REUSABLE_INTENT_STATUSES.has(pi.status),
    ) ?? null;
  return {
    reusable,
    inFlight: candidates.some((pi) => pi.status === 'succeeded' || pi.status === 'processing'),
    latestId: latest?.id ?? null,
    latestStatus: latest?.status ?? null,
  };
}

async function customerSessionSecret(stripe: Stripe, customerId: string) {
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
  return session.client_secret;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
