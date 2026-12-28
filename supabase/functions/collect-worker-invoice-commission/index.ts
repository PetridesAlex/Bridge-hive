// collect-worker-invoice-commission
// Off-session automatic collection for one commission invoice.
// HARD GATE: refuses unless platform_settings.commission_auto_collect_enabled
// is true AND the invoice.collection_policy is charge_on_issue.
// Fail-closed without claim_worker_invoice_payment_attempt (no silent bypass).
// Intended for a durable job runner (service role). Not enabled by default.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import Stripe from 'https://esm.sh/stripe@17.5.0?target=deno';
import {
  paymentIntentIdempotencyKey,
  resolveLiveStripeMode,
} from '../_shared/stripe-mode.ts';
import { classifyPaymentFailure } from '../_shared/payment-failure.ts';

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
    const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim() ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? '';
    const mode = resolveLiveStripeMode({
      STRIPE_SECRET_KEY: stripeKey,
      STRIPE_MODE: Deno.env.get('STRIPE_MODE'),
    });
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;

    if (!mode || !webhookSecret || !serviceKey) {
      return json({ error: 'payment_unavailable' }, 503);
    }

    // Service-role or dedicated collect dispatch secret — never call from the mobile client.
    // Exact SUPABASE_SERVICE_ROLE_KEY match can fail across legacy JWT vs new secret-key formats.
    const collectSecret =
      Deno.env.get('WORKER_COMMISSION_COLLECT_SECRET')?.trim() ?? '';
    const incoming = req.headers.get('Authorization') ?? '';
    const authorized =
      incoming === `Bearer ${serviceKey}` ||
      (collectSecret.length >= 16 && incoming === `Bearer ${collectSecret}`);
    if (!authorized) {
      return json({ error: 'unauthorized' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: enabled, error: flagError } = await admin.rpc(
      'is_commission_auto_collect_enabled',
    );
    if (flagError || enabled !== true) {
      return json({
        skipped: true,
        reason: 'auto_collect_disabled',
      });
    }

    const body = await req.json().catch(() => ({}));
    const invoiceId = typeof body?.invoice_id === 'string' ? body.invoice_id : null;
    if (!invoiceId) {
      return json({ error: 'invoice_required' }, 400);
    }

    const { data: invoice, error: invoiceError } = await admin
      .from('worker_commission_invoices')
      .select(
        'id, invoice_number, worker_id, status, currency, commission_amount_minor, commission_rate_bps, stripe_customer_id, stripe_payment_intent_id, collection_policy',
      )
      .eq('id', invoiceId)
      .maybeSingle();

    if (invoiceError || !invoice) {
      return json({ error: 'invoice_not_found' }, 404);
    }

    if (invoice.collection_policy !== 'charge_on_issue') {
      return json({ skipped: true, reason: 'collection_policy_not_charge_on_issue' });
    }

    if (!['open', 'past_due'].includes(invoice.status)) {
      return json({ skipped: true, reason: 'invoice_not_collectible' });
    }

    const { data: authz } = await admin
      .from('worker_commission_payment_authorizations')
      .select(
        'worker_id, revoked_at, stripe_customer_id, default_payment_method_id',
      )
      .eq('worker_id', invoice.worker_id)
      .maybeSingle();

    if (
      !authz ||
      authz.revoked_at ||
      !authz.default_payment_method_id ||
      !authz.stripe_customer_id
    ) {
      return json({ skipped: true, reason: 'authorization_missing' });
    }

    // Prefer reconciling an existing unfinished intent over creating a new one.
    // Must happen before claiming only when the intent already succeeded/processing —
    // otherwise claim first so manual path cannot race a second charge.
    const stripe = new Stripe(stripeKey, {
      apiVersion: '2024-11-20.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });

    if (invoice.stripe_payment_intent_id) {
      try {
        const existing = await stripe.paymentIntents.retrieve(
          invoice.stripe_payment_intent_id,
        );
        if (existing.status === 'succeeded' || existing.status === 'processing') {
          return json({
            ok: true,
            reused: true,
            reconciled: true,
            paymentIntentId: existing.id,
            status: existing.status,
          });
        }
      } catch {
        // Fall through; claim + create still require the durable lease.
      }
    }

    const idempotencyKey = `auto-collect-${invoice.id}-v1`;
    const { data: attempt, error: claimError } = await admin.rpc(
      'claim_worker_invoice_payment_attempt',
      {
        p_invoice_id: invoice.id,
        p_mode: 'automatic',
        p_stripe_mode: mode,
        p_idempotency_key: idempotencyKey,
        p_lease_seconds: 180,
      },
    );

    if (claimError) {
      // Fail closed: missing migration must not bypass duplicate-charge protection.
      if (/function .* does not exist|Could not find/i.test(claimError.message ?? '')) {
        return json(
          {
            error: 'lease_rpc_unavailable',
            message:
              'Automatic collection requires claim_worker_invoice_payment_attempt.',
          },
          503,
        );
      }
      if ((claimError.message ?? '').includes('PAYMENT_ATTEMPT_IN_FLIGHT')) {
        return json({ skipped: true, reason: 'attempt_in_flight' }, 409);
      }
      console.error('claim attempt failed', claimError.message);
      return json({ error: 'claim_failed' }, 500);
    }

    if (!attempt?.id) {
      return json({ error: 'lease_rpc_unavailable' }, 503);
    }

    const amount = invoice.commission_amount_minor as number;
    const currency = String(invoice.currency).toLowerCase();
    const customerId = authz.stripe_customer_id as string;
    const paymentMethodId = authz.default_payment_method_id as string;

    if (invoice.stripe_payment_intent_id) {
      try {
        const existing = await stripe.paymentIntents.retrieve(
          invoice.stripe_payment_intent_id,
        );
        if (existing.status === 'succeeded' || existing.status === 'processing') {
          await admin.rpc('complete_worker_invoice_payment_attempt', {
            p_attempt_id: attempt.id,
            p_status: existing.status === 'succeeded' ? 'succeeded' : 'processing',
            p_payment_intent_id: existing.id,
            p_failure_class: existing.status === 'processing' ? 'processing' : null,
          });
          return json({
            ok: true,
            reused: true,
            paymentIntentId: existing.id,
            status: existing.status,
          });
        }
        if (
          existing.status === 'requires_payment_method' ||
          existing.status === 'requires_confirmation' ||
          existing.status === 'requires_action'
        ) {
          // Do not tight-loop SCA; leave for manual Complete payment.
          await admin.rpc('complete_worker_invoice_payment_attempt', {
            p_attempt_id: attempt.id,
            p_status: 'requires_action',
            p_payment_intent_id: existing.id,
            p_failure_class: 'authentication_required',
            p_failure_code: 'authentication_required',
          });
          return json({
            ok: false,
            requiresAction: true,
            paymentIntentId: existing.id,
          });
        }
      } catch {
        // Fall through to create.
      }
    }

    let paymentIntent: Stripe.PaymentIntent;
    try {
      paymentIntent = await stripe.paymentIntents.create(
        {
          amount,
          currency,
          customer: customerId,
          payment_method: paymentMethodId,
          off_session: true,
          confirm: true,
          payment_method_types: ['card'],
          description: `Bridge Hive commission ${invoice.invoice_number} (automatic)`,
          metadata: {
            bridge_hive_invoice_id: invoice.id,
            bridge_hive_worker_id: invoice.worker_id,
            bridge_hive_invoice_number: invoice.invoice_number,
            bridge_hive_stripe_mode: mode,
            bridge_hive_lane: 'live',
            bridge_hive_collection: 'automatic',
          },
        },
        {
          idempotencyKey: paymentIntentIdempotencyKey(
            invoice.id,
            invoice.stripe_payment_intent_id,
            null,
            'invoice-auto-v1',
          ),
        },
      );
    } catch (err) {
      const e = err as {
        code?: string;
        decline_code?: string;
        payment_intent?: { id?: string; status?: string };
        message?: string;
      };
      const failureClass = classifyPaymentFailure({
        intentStatus: e.payment_intent?.status,
        errorCode: e.code,
        declineCode: e.decline_code,
      });
      await admin.rpc('complete_worker_invoice_payment_attempt', {
        p_attempt_id: attempt.id,
        p_status: failureClass === 'authentication_required' ? 'requires_action' : 'failed',
        p_payment_intent_id: e.payment_intent?.id ?? null,
        p_failure_class: failureClass,
        p_failure_code: e.code ?? e.decline_code ?? null,
      });
      // Failure notifications are prepared by apply_worker_invoice_provider_event
      // when Stripe delivers payment_intent.payment_failed (deduped).
      return json({
        ok: false,
        failureClass,
        paymentIntentId: e.payment_intent?.id ?? null,
      });
    }

    if (paymentIntent.status === 'succeeded') {
      await admin.rpc('complete_worker_invoice_payment_attempt', {
        p_attempt_id: attempt.id,
        p_status: 'succeeded',
        p_payment_intent_id: paymentIntent.id,
      });
      await admin
        .from('worker_commission_invoices')
        .update({
          stripe_customer_id: customerId,
          stripe_payment_intent_id: paymentIntent.id,
        })
        .eq('id', invoice.id);
      return json({
        ok: true,
        paymentIntentId: paymentIntent.id,
        status: paymentIntent.status,
      });
    }

    if (paymentIntent.status === 'processing') {
      await admin.rpc('complete_worker_invoice_payment_attempt', {
        p_attempt_id: attempt.id,
        p_status: 'processing',
        p_payment_intent_id: paymentIntent.id,
        p_failure_class: 'processing',
      });
      return json({
        ok: true,
        paymentIntentId: paymentIntent.id,
        status: 'processing',
      });
    }

    if (paymentIntent.status === 'requires_action') {
      await admin.rpc('complete_worker_invoice_payment_attempt', {
        p_attempt_id: attempt.id,
        p_status: 'requires_action',
        p_payment_intent_id: paymentIntent.id,
        p_failure_class: 'authentication_required',
        p_failure_code: 'authentication_required',
      });
      return json({
        ok: false,
        requiresAction: true,
        paymentIntentId: paymentIntent.id,
      });
    }

    const failureClass = classifyPaymentFailure({
      intentStatus: paymentIntent.status,
      errorCode: paymentIntent.last_payment_error?.code,
      declineCode: paymentIntent.last_payment_error?.decline_code,
    });
    await admin.rpc('complete_worker_invoice_payment_attempt', {
      p_attempt_id: attempt.id,
      p_status: 'failed',
      p_payment_intent_id: paymentIntent.id,
      p_failure_class: failureClass,
      p_failure_code:
        paymentIntent.last_payment_error?.code ??
        paymentIntent.last_payment_error?.decline_code ??
        null,
    });
    return json({
      ok: false,
      failureClass,
      paymentIntentId: paymentIntent.id,
      status: paymentIntent.status,
    });
  } catch (err) {
    const e = err as { message?: string };
    console.error('collect-worker-invoice-commission error', e?.message);
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
