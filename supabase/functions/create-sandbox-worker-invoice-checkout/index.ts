// create-sandbox-worker-invoice-checkout
// Hosted Checkout fallback for isolated TEST invoices.
// Uses STRIPE_TEST_SECRET_KEY only. Requires is_payment_sandbox_tester.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import Stripe from 'https://esm.sh/stripe@17.5.0?target=deno';
import {
  CHECKOUT_API_VERSION,
  checkoutBrandingParams,
  checkoutCardWalletParams,
  CHECKOUT_PRESENTATION,
  checkoutInvoiceProduct,
  formatCheckoutDate,
  formatCheckoutMoney,
  checkoutSessionHasBridgeHiveBranding,
  checkoutSessionUsesCardWalletsOnly,
  checkoutSessionUsesCurrentPresentation,
} from '../_shared/checkout-payment-methods.ts';
import { resolveSandboxPaymentSecrets } from '../_shared/stripe-mode.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

function isAllowedCheckoutOrigin(appPublicUrl: string, extraAllowed: string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(appPublicUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
    return true;
  }
  return extraAllowed.some((entry) => {
    try {
      return new URL(entry).origin === parsed.origin;
    } catch {
      return entry === parsed.origin;
    }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Fail closed until BOTH test secret and test webhook secret are configured.
    const resolved = resolveSandboxPaymentSecrets({
      STRIPE_TEST_SECRET_KEY: Deno.env.get('STRIPE_TEST_SECRET_KEY'),
      STRIPE_TEST_WEBHOOK_SECRET: Deno.env.get('STRIPE_TEST_WEBHOOK_SECRET'),
    });
    const rawAppUrl = Deno.env.get('APP_PUBLIC_URL') ?? 'http://127.0.0.1:8081';
    const extraOrigins = (Deno.env.get('CHECKOUT_ALLOWED_ORIGINS') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ error: 'unauthorized' }, 401);
    }

    if (!resolved) {
      return json(
        {
          error: 'payment_unavailable',
          message: 'Payment is temporarily unavailable. Please try again later.',
        },
        503,
      );
    }

    if (!isAllowedCheckoutOrigin(rawAppUrl, extraOrigins)) {
      return json(
        {
          error: 'payment_unavailable',
          message: 'Payment is temporarily unavailable. Please try again later.',
        },
        503,
      );
    }

    const appUrl = new URL(rawAppUrl).origin;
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
      .select('is_app_review_demo, is_payment_sandbox_tester')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profile?.is_app_review_demo === true) {
      return json(
        {
          error: 'app_review_demo_forbidden',
          message: 'Demonstration accounts cannot start payments.',
        },
        403,
      );
    }

    if (profile?.is_payment_sandbox_tester !== true) {
      return json(
        {
          error: 'sandbox_tester_required',
          message: 'Sandbox payments require a server-authorized test account.',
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
      .from('worker_sandbox_commission_invoices')
      .select(
        'id, invoice_number, worker_id, status, currency, gross_amount_minor, commission_amount_minor, commission_rate_bps, issued_at, due_at, stripe_customer_id, stripe_checkout_session_id',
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

    const stripe = new Stripe(resolved.key, {
      apiVersion: CHECKOUT_API_VERSION as Stripe.LatestApiVersion,
      httpClient: Stripe.createFetchHttpClient(),
    });

    let customerId = invoice.stripe_customer_id as string | null;
    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          email: user.email ?? undefined,
          metadata: {
            bridge_hive_worker_id: user.id,
            bridge_hive_lane: 'sandbox',
          },
        },
        { idempotencyKey: `sandbox-worker-customer-${user.id}` },
      );
      customerId = customer.id;
    }

    if (invoice.stripe_checkout_session_id) {
      try {
        const existing = await stripe.checkout.sessions.retrieve(
          invoice.stripe_checkout_session_id,
        );
        if (
          existing.status === 'open' &&
          existing.url &&
          existing.amount_total === invoice.commission_amount_minor &&
          checkoutSessionUsesCardWalletsOnly(existing.payment_method_types) &&
          checkoutSessionHasBridgeHiveBranding(existing) &&
          checkoutSessionUsesCurrentPresentation(existing)
        ) {
          return json({ url: existing.url, reused: true, lane: 'sandbox' });
        }
      } catch {
        // create a new session
      }
    }

    const rateBps =
      typeof invoice.commission_rate_bps === 'number'
        ? invoice.commission_rate_bps
        : 1700;
    const ratePercent = (rateBps / 100).toFixed(rateBps % 100 === 0 ? 0 : 2);

    const session = await stripe.checkout.sessions.create(
      {
        customer: customerId,
        mode: 'payment',
        ...checkoutCardWalletParams,
        ...checkoutBrandingParams(Deno.env.get('STRIPE_TEST_CHECKOUT_LOGO_FILE')),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: String(invoice.currency).toLowerCase(),
              unit_amount: invoice.commission_amount_minor,
              product_data: checkoutInvoiceProduct({
                invoiceNumber: invoice.invoice_number,
                ratePercent,
                grossLabel: formatCheckoutMoney(
                  invoice.gross_amount_minor,
                  invoice.currency,
                ),
                issuedLabel: formatCheckoutDate(invoice.issued_at),
                dueLabel: formatCheckoutDate(invoice.due_at),
              }),
            },
          },
        ],
        success_url: `${appUrl}/invoices/${invoice.id}?payment_status=pending&lane=sandbox`,
        cancel_url: `${appUrl}/invoices/${invoice.id}?payment_status=cancelled&lane=sandbox`,
        metadata: {
          bridge_hive_invoice_id: invoice.id,
          bridge_hive_worker_id: user.id,
          bridge_hive_invoice_number: invoice.invoice_number,
          bridge_hive_stripe_mode: 'test',
          bridge_hive_lane: 'sandbox',
          bridge_hive_checkout_presentation: CHECKOUT_PRESENTATION,
        },
        payment_intent_data: {
          receipt_email: user.email ?? undefined,
          metadata: {
            bridge_hive_invoice_id: invoice.id,
            bridge_hive_worker_id: user.id,
            bridge_hive_stripe_mode: 'test',
            bridge_hive_lane: 'sandbox',
          },
        },
      },
      { idempotencyKey: `sandbox-invoice-checkout-${invoice.id}-v10` },
    );

    if (!session.url) {
      return json({ error: 'checkout_unavailable' }, 502);
    }

    const { error: recordError } = await supabase.rpc(
      'record_worker_sandbox_invoice_checkout',
      {
        p_invoice_id: invoice.id,
        p_stripe_customer_id: customerId,
        p_checkout_session_id: session.id,
      },
    );

    if (recordError) {
      console.error('record_worker_sandbox_invoice_checkout failed');
      return json({ error: 'checkout_record_failed' }, 500);
    }

    return json({ url: session.url, reused: false, lane: 'sandbox' });
  } catch {
    console.error('create-sandbox-worker-invoice-checkout error');
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
