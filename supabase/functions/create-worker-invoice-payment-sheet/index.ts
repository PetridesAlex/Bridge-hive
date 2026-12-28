// create-worker-invoice-payment-sheet
// Live PaymentSheet for one worker commission invoice.
// Client may send only { invoice_id }. Amount/currency/ownership are server-derived.
// Uses STRIPE_SECRET_KEY only. Paid state is applied by stripe-webhook, never here.
// Shares invoice-level attempt lease with automatic collection when migration is applied.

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
          failureClass: 'processing',
        },
        409,
      );
    }

    // Shared invoice-level lease with automatic collection when migration is applied.
    // Soft only when the claim RPC is missing (pre-migration). Other claim errors fail closed.
    try {
      await claimManualAttempt(supabase, invoice.id, mode, known.latestId);
    } catch (claimErr) {
      if ((claimErr as { code?: string }).code === 'PAYMENT_ATTEMPT_IN_FLIGHT') {
        return json(
          {
            error: 'payment_unavailable',
            message:
              'A payment for this invoice is already being processed. It will show as paid shortly.',
            failureClass: 'processing',
          },
          409,
        );
      }
      throw claimErr;
    }

    if (
      known.reusable &&
      known.reusable.client_secret &&
      known.reusable.amount === amount &&
      known.reusable.currency === currency
    ) {
      const reuseCustomer =
        typeof known.reusable.customer === 'string' ? known.reusable.customer : customerId;
      await recordPaymentIntentSoft(supabase, invoice.id, reuseCustomer, known.reusable.id);
      const failureClass = classifyIntent(known.reusable);
      return json({
        paymentIntent: known.reusable.client_secret,
        paymentIntentId: known.reusable.id,
        customer: reuseCustomer,
        customerSessionClientSecret: await customerSessionSecret(stripe, reuseCustomer),
        reused: true,
        publishableKeyMode: mode,
        lane: 'live',
        receiptLabel: null,
        failureClass,
        recoveryHint: recoveryHint(failureClass),
      });
    }

    // Replacement is only allowed after lease claim. Cancel every recoverable
    // peer for this invoice (none are being reused) before creating a new PI.
    await cancelSupersededRecoverableIntents(stripe, known.candidates, null);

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
          bridge_hive_collection: 'manual',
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

    await recordPaymentIntentSoft(supabase, invoice.id, customerId, paymentIntent.id);

    return json({
      paymentIntent: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      customer: customerId,
      customerSessionClientSecret: await customerSessionSecret(stripe, customerId),
      reused: false,
      publishableKeyMode: mode,
      lane: 'live',
      receiptLabel: null,
      failureClass: null,
      recoveryHint: null,
    });
  } catch (err) {
    const e = err as {
      type?: string;
      code?: string;
      param?: string;
      message?: string;
    };
    if (e?.code === 'INTENT_RECONCILE_FAILED' || e?.code === 'PAYMENT_ATTEMPT_CLAIM_FAILED') {
      return json(
        {
          error: 'payment_unavailable',
          message:
            'A payment for this invoice could not be started safely. Please try again shortly.',
        },
        409,
      );
    }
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
  candidates: Stripe.PaymentIntent[];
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

  // Dedupe by id (retrieve + search overlap).
  const byId = new Map<string, Stripe.PaymentIntent>();
  for (const pi of candidates) byId.set(pi.id, pi);
  const unique = [...byId.values()].sort((a, b) => b.created - a.created);
  const latest = unique[0] ?? null;
  // Checkout-created intents can only be confirmed inside Checkout, so only reuse our own.
  const reusable =
    unique.find(
      (pi) =>
        pi.metadata?.bridge_hive_lane === 'live' && REUSABLE_INTENT_STATUSES.has(pi.status),
    ) ?? null;
  return {
    reusable,
    inFlight: unique.some((pi) => pi.status === 'succeeded' || pi.status === 'processing'),
    latestId: latest?.id ?? null,
    latestStatus: latest?.status ?? null,
    candidates: unique,
  };
}

async function cancelSupersededRecoverableIntents(
  stripe: Stripe,
  candidates: Stripe.PaymentIntent[],
  reused: Stripe.PaymentIntent | null,
) {
  for (const pi of candidates) {
    if (reused && pi.id === reused.id) continue;
    if (!REUSABLE_INTENT_STATUSES.has(pi.status)) continue;
    if (pi.metadata?.bridge_hive_lane !== 'live') continue;
    try {
      await stripe.paymentIntents.cancel(pi.id, {
        cancellation_reason: 'abandoned',
      });
    } catch (err) {
      const e = err as { message?: string };
      console.error('cancel_superseded_intent_failed', pi.id, e?.message);
      // Fail closed: do not create a replacement if we cannot retire a recoverable peer.
      throw Object.assign(new Error('INTENT_RECONCILE_FAILED'), {
        code: 'INTENT_RECONCILE_FAILED',
      });
    }
  }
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

async function claimManualAttempt(
  supabase: ReturnType<typeof createClient>,
  invoiceId: string,
  mode: string,
  latestIntentId: string | null,
) {
  const attemptKey = `manual-${invoiceId}-${latestIntentId ?? 'new'}`;
  const { error } = await supabase.rpc('claim_worker_invoice_payment_attempt', {
    p_invoice_id: invoiceId,
    p_mode: 'manual',
    p_stripe_mode: mode,
    p_idempotency_key: attemptKey,
    p_lease_seconds: 180,
  });
  if (!error) return;
  // Pre-migration only: RPC absent. Auto-collect path fails closed separately.
  if (/function .* does not exist|Could not find/i.test(error.message)) return;
  if (error.message.includes('PAYMENT_ATTEMPT_IN_FLIGHT')) {
    throw Object.assign(new Error('PAYMENT_ATTEMPT_IN_FLIGHT'), {
      code: 'PAYMENT_ATTEMPT_IN_FLIGHT',
    });
  }
  // Migration present but claim failed — do not silently bypass coordination.
  throw Object.assign(new Error(error.message), { code: 'PAYMENT_ATTEMPT_CLAIM_FAILED' });
}

async function recordPaymentIntentSoft(
  supabase: ReturnType<typeof createClient>,
  invoiceId: string,
  customerId: string,
  paymentIntentId: string,
) {
  // Soft: deferred migration may not be applied yet.
  const { error } = await supabase.rpc('record_worker_invoice_payment_intent', {
    p_invoice_id: invoiceId,
    p_stripe_customer_id: customerId,
    p_payment_intent_id: paymentIntentId,
  });
  if (error && !/function .* does not exist|Could not find/i.test(error.message)) {
    console.error('record_worker_invoice_payment_intent failed', error.message);
  }
}

function classifyIntent(pi: Stripe.PaymentIntent): string | null {
  if (pi.status === 'requires_action') return 'authentication_required';
  if (pi.status === 'requires_payment_method') return 'hard_decline';
  if (pi.status === 'processing') return 'processing';
  return null;
}

function recoveryHint(failureClass: string | null): string | null {
  if (failureClass === 'hard_decline') {
    return 'Automatic payment was unsuccessful. Retry with your saved card or choose another card.';
  }
  if (failureClass === 'authentication_required') {
    return 'Your bank needs you to confirm this payment. Select Complete payment.';
  }
  if (failureClass === 'processing') {
    return 'We are checking this payment. Please wait before trying again.';
  }
  return null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
