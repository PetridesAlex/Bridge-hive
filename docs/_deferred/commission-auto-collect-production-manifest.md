# Commission auto-collect — production release manifest

**Status:** prepared only. Not approved for execution.  
**Do not apply, deploy, merge, charge Live, enable cron, build, submit, or OTA from this document alone.**

Initial production deployment must leave both collection gates **OFF**:

- `platform_settings.commission_auto_collect_enabled.enabled = false`
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` unset, and the route absent from `vercel.json`

## Saved source

- Branch: `feat/commission-auto-collect-manual-retry`
- Deferred migration: `supabase/deferred_migrations/20261217120000_commission_auto_collect.sql`
- SHA-256: `e56e797b12d35593d1522934ace88ce5537cdcf24686fc62af639b861a518d64`

## 042 is not a prerequisite

`supabase/deferred_migrations/042_live_worker_invoice_payment_intent.sql`  
SHA-256: `7a4dc137d6f0bcffe790dd5abfbc8f3181a1373917894859d929c5217b771692`

Do **not** apply 042 as part of this release.

- Applied migrations do not define `record_worker_invoice_payment_intent`.
- The auto-collect migration already creates that function.
- 042 also replaces `apply_worker_invoice_provider_event` with a `p_livemode` signature and a stored provider-id match.
- The auto-collect migration replaces the same function with the recovery/lease behavior proven on Bridge-Hive-Test, without `p_livemode`.
- Current `stripe-webhook` calls the 8-argument apply RPC and does not pass `p_livemode`.
- Applying 042 before or after the auto-collect migration would overwrite one of those apply implementations.

Leave 042 deferred until a later package reconciles provider-id matching with the auto-collect apply function.

## Production objects to release later

Migration, moved into `supabase/migrations/` only after approval:

- `20261217120000_commission_auto_collect.sql`

Edge functions, currently absent from production project `hfnymqjrbppculcofaag`:

- `create-worker-payment-setup-sheet` (`verify_jwt` true)
- `confirm-worker-payment-authorization` (`verify_jwt` true)
- `collect-worker-invoice-commission` (`verify_jwt` false; service-role or `WORKER_COMMISSION_COLLECT_SECRET`)

Edge functions already present on production and requiring redeploy of this branch’s source:

- `create-worker-invoice-payment-sheet`
- `stripe-webhook`

Web:

- Deploy `apps/web` including `/api/internal/worker-commission-auto-collect`
- Do **not** add that path to `vercel.json` in the initial deployment
- Runner prefers `WORKER_COMMISSION_COLLECT_SECRET` when it is at least 16 characters

Public mobile configuration, later binary only:

- `EXPO_PUBLIC_SUPABASE_URL` = production project
- `EXPO_PUBLIC_STRIPE_PAYMENTS_MODE=live`
- `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` must be `pk_live_`
- Current production TestFlight build 14 does not contain the payment-method screen

## Server-only secrets

Never place these in the mobile bundle or EAS public env:

- `STRIPE_SECRET_KEY` (`sk_live_` or restricted live key)
- `STRIPE_WEBHOOK_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY`
- `WORKER_COMMISSION_COLLECT_SECRET`
- `WORKER_PUSH_DISPATCH_SECRET` or `CRON_SECRET` for the runner route
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` stays unset

Live webhook:

- Endpoint: production `stripe-webhook`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `checkout.session.expired`, refund events already handled by the function
- Signature verification uses `STRIPE_WEBHOOK_SECRET`
- Invoice settlement remains webhook-authoritative

Live Stripe account readiness was **not** inspected. No authorized Live credential was available in the local env files, and the test-mode account response must not be used as Live proof.

## Worker authorization

- No backfill of saved cards.
- A worker must give explicit consent `commission-auto-v1` and complete SetupIntent before a new invoice can be `charge_on_issue`.
- Without an active authorization, newly issued invoices stay `manual`.
- Revocation does not rewrite invoices already issued.

## Deployment order, gates OFF

1. Confirm production collection flag is false or absent, and cron unset.
2. Apply only the auto-collect migration.
3. Set server secrets.
4. Deploy the edge functions listed above.
5. Point the Live webhook at production `stripe-webhook` and store the signing secret.
6. Deploy web with the runner route present and cron unset.
7. Confirm flag false, cron unset, and collect skipped while disabled.
8. Ship a later production mobile binary only after a separate build approval.
9. Enable either gate only after a separate activation approval.

## Rollback / disable

1. Set `commission_auto_collect_enabled` to false.
2. Unset `WORKER_COMMISSION_AUTO_COLLECT_CRON`.
3. Leave `vercel.json` without the auto-collect cron.
4. Existing invoices, authorizations, and webhook settlement stay in place.
5. Do not drop payment history tables as a rollback.
