# Commission auto-collect — production release manifest

**Status:** production schema reconciled read-only on 21 Dec 2026. Remaining deployment is not approved for execution.  
**Do not reapply SQL, repair migration history, merge, charge Live, enable cron, build, submit, or OTA from this document alone.**

Both collection gates must stay **OFF**:

- `platform_settings.commission_auto_collect_enabled.enabled = false`
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` unset, and the route absent from `vercel.json`

## Saved source

- Branch: `feat/commission-auto-collect-manual-retry`
- HEAD at reconciliation: `d6370537ddbc9447b4ae5d9a11a869b7382bb1b0`
- Saved SQL: `supabase/deferred_migrations/20261217120000_commission_auto_collect.sql`
- SHA-256: `e56e797b12d35593d1522934ace88ce5537cdcf24686fc62af639b861a518d64`

## Migration reconciliation

The saved migration is present as schema on both projects. Neither project has a `supabase_migrations.schema_migrations` row for version `20261217120000` or name `commission_auto_collect`. That is consistent with a manual SQL Editor apply. History was not repaired.

| Check | Production `hfnymqjrbppculcofaag` | Test `egtpiprwqgmkogthkmew` |
| --- | --- | --- |
| Migration-history entry | Absent | Absent |
| Authorization, attempt, and job tables | Present, RLS on | Present, RLS on |
| Invoice collection/failure/lease columns | Present | Present |
| Expected RPCs and both invoice triggers | Present | Present |
| `apply_worker_invoice_provider_event` signature | 8-argument, no `p_livemode` | Same |
| Apply comment and `failure_ignored_settled` | Matches saved SQL | Matches saved SQL |
| Inspected function-body MD5s | Identical to Test | Identical to production |
| Collection flag / RPC | `enabled: false` / false | `enabled: false` / false |
| Pending or processing jobs | 0 | 0 |
| Authorization rows | 0 | Present from earlier Test fixtures |

Production invoices currently counted: 1 row with `collection_policy` null. The migration does not rewrite existing invoices.

Do **not** apply this SQL again.

## 042 remains excluded

`supabase/deferred_migrations/042_live_worker_invoice_payment_intent.sql`  
SHA-256: `7a4dc137d6f0bcffe790dd5abfbc8f3181a1373917894859d929c5217b771692`

Do **not** apply 042.

- The applied auto-collect schema already contains `record_worker_invoice_payment_intent`.
- Both projects currently expose the 8-argument apply RPC from the auto-collect SQL, without `p_livemode`.
- 042 would replace that apply function with a different signature and provider-id match.
- Current `stripe-webhook` calls the 8-argument apply RPC and does not pass `p_livemode`.

## Completed step

1. Production schema for `20261217120000_commission_auto_collect.sql` is present, with the collection flag off. History has no matching row.

## Remaining production deployment, gates OFF

Production function inventory at reconciliation:

- Absent: `create-worker-payment-setup-sheet`, `confirm-worker-payment-authorization`, `collect-worker-invoice-commission`
- Present and needing this branch’s source: `create-worker-invoice-payment-sheet` v4, `stripe-webhook` v2

Production secret names:

- Present: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- Absent: `WORKER_COMMISSION_COLLECT_SECRET`, `STRIPE_MODE`
- Secret values were not read. Live Stripe account readiness was not inspected.

Order:

1. Keep the production collection flag false. Do not set `WORKER_COMMISSION_AUTO_COLLECT_CRON=1`.
2. Set the missing server-only secret `WORKER_COMMISSION_COLLECT_SECRET`. Confirm Live `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` without printing values.
3. Deploy `create-worker-payment-setup-sheet` and `confirm-worker-payment-authorization` with JWT verification on.
4. Deploy `collect-worker-invoice-commission` with JWT verification off, still requiring service-role or collect-secret bearer.
5. Redeploy `create-worker-invoice-payment-sheet` and `stripe-webhook` from this branch.
6. Confirm the Live webhook endpoint is production `stripe-webhook`, signature-verified, and subscribed to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `checkout.session.expired`, `charge.refunded`, and `charge.refund.updated`.
7. Deploy web including `/api/internal/worker-commission-auto-collect`. Do not add that path to `vercel.json`. Leave the cron variable unset. The runner prefers `WORKER_COMMISSION_COLLECT_SECRET` when it is at least 16 characters.
8. Reconfirm flag false, cron unset, and collect skipped while disabled.
9. Ship a later production mobile binary only after separate build approval. Current production TestFlight build 14 does not contain the payment-method screen. Production public config must use the production Supabase URL, `EXPO_PUBLIC_STRIPE_PAYMENTS_MODE=live`, and a `pk_live_` publishable key.
10. Enable either gate only after a separate activation approval.

## Server-only secrets

Never place these in the mobile bundle or EAS public env:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY`
- `WORKER_COMMISSION_COLLECT_SECRET`
- `WORKER_PUSH_DISPATCH_SECRET` or `CRON_SECRET`
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` stays unset

## Worker authorization

- No backfill of saved cards. Production currently has no authorization rows.
- A worker must give explicit consent `commission-auto-v1` and complete SetupIntent before a new invoice can be `charge_on_issue`.
- Without an active authorization, newly issued invoices stay `manual`.
- Revocation does not rewrite invoices already issued.

## Rollback / disable

1. Set `commission_auto_collect_enabled` to false.
2. Unset `WORKER_COMMISSION_AUTO_COLLECT_CRON`.
3. Leave `vercel.json` without the auto-collect cron.
4. Existing invoices, authorizations, and webhook settlement stay in place.
5. Do not drop payment history tables as a rollback.
6. Do not reapply the migration as a rollback.
