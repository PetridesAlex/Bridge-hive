# Commission auto-collect — Bridge-Hive-Test staging plan

**Status:** staging executed on Bridge-Hive-Test; see `commission-auto-collect-staging-evidence.md`.  
**Project:** Bridge-Hive-Test (`egtpiprwqgmkogthkmew`)  
**Stripe:** test secret / test restricted key + test webhook secret only  
**Auto charges:** remain disabled until a separate Live activation step  
**Production migration:** still deferred (`supabase/deferred_migrations/` only)

## Exact artifacts

| Artifact | Path / name |
| --- | --- |
| Migration | `supabase/deferred_migrations/20261217120000_commission_auto_collect.sql` |
| Edge: SetupIntent sheet | `create-worker-payment-setup-sheet` |
| Edge: confirm authorization | `confirm-worker-payment-authorization` |
| Edge: collect (service-role) | `collect-worker-invoice-commission` (`verify_jwt=false`) |
| Edge: PaymentSheet | `create-worker-invoice-payment-sheet` (shared lease) |
| Edge: webhooks | `stripe-webhook`, `stripe-test-webhook` (failure_class in provider_data) |
| Runner | `GET/POST /api/internal/worker-commission-auto-collect` |
| Runner gate | `WORKER_COMMISSION_AUTO_COLLECT_CRON=1` (unset on Test until smoke) |
| Platform flag | `platform_settings.commission_auto_collect_enabled = false` (default) |

## Restricted-key permission audit (before deploy)

Audit the Test restricted key against **actual API calls** in this branch. Do **not** grant `refunds` write because webhooks may read charge / refund event payloads.

| API call site | Stripe resources | Minimum permissions |
| --- | --- | --- |
| `create-worker-payment-setup-sheet` | `customers.create`, `setupIntents.create`, `customerSessions.create` | Customers write; SetupIntents write; CustomerSessions write |
| `confirm-worker-payment-authorization` | `setupIntents.retrieve`, `paymentMethods.retrieve` | SetupIntents read; PaymentMethods read |
| `create-worker-invoice-payment-sheet` | `customers.create`, `paymentIntents.create/retrieve/search`, `customerSessions.create` | Customers write; PaymentIntents write + read + search; CustomerSessions write |
| `collect-worker-invoice-commission` | `paymentIntents.create` (off_session confirm), `paymentIntents.retrieve` | PaymentIntents write + read |
| `create-worker-invoice-checkout` (existing) | `customers.create`, `checkout.sessions.create/retrieve` | Customers write; Checkout Sessions write + read |
| Webhooks | Signature verify only; apply via Supabase RPC | **No** Stripe write; **no** `Refunds` write |

Explicitly **omit:** `Refunds` write, `Charges` write, Connect payouts, Issuing.

## Staging steps (do not execute yet)

1. **Confirm project**  
   Supabase CLI linked to Bridge-Hive-Test only. Refuse if project ref is production `hfnymqjrbppculcofaag`.

2. **Apply migration (Test only)**  
   Move/copy `20261217120000_commission_auto_collect.sql` into applied migrations for Test, then:
   ```bash
   supabase db push --project-ref egtpiprwqgmkogthkmew
   ```
   Verify:
   - Flag row uses `platform_settings.value_json` (not `value`); `enabled` is false  
   - `is_commission_auto_collect_enabled()` returns false  
   - Existing invoices keep `collection_policy` null/manual and original `due_at`  
   - `claim_worker_invoice_payment_attempt` exists

3. **Deploy edge functions to Test** (Stripe **test** secrets):  
   `create-worker-payment-setup-sheet`, `confirm-worker-payment-authorization`, `collect-worker-invoice-commission`, `create-worker-invoice-payment-sheet`, `stripe-webhook` **or** `stripe-test-webhook` as configured for Test.

4. **Disposable fixtures** (delete after):  
   - Worker A: authorize card with Stripe test PM `pm_card_visa` → new invoice → expect `collection_policy=charge_on_issue` but **no charge** while flag off  
   - Worker B: no auth → new invoice → `collection_policy=manual`, same 10-day `due_at`  
   - Worker C: existing open invoice from before migration → still manual; due_at unchanged  
   - Decline path: temporarily enable flag **on Test only**, enqueue job, charge with `pm_card_chargeCustomerFail` / insufficient_funds → failure_class `hard_decline`, deduped notify, then manual PaymentSheet success → `paid`  
   - SCA path: `pm_card_authenticationRequired` → `authentication_required` → Complete payment  
   - Concurrency: hold lease via auto collect, second manual sheet → 409 / attempt_in_flight  
   - Repeat taps: same PaymentIntent reused; no second PI  
   - Processing: leave PI `processing` → neither path creates a new PI  
   - Webhooks: replay same `event.id` → `duplicate`; fail-then-succeed out of order → paid stays paid  
   - Revoke consent: new invoices become `manual`; prior open `charge_on_issue` rows unchanged; flag-off still no auto charge

5. **Runner configuration (Test only, optional smoke)**  
   - Env: `WORKER_COMMISSION_AUTO_COLLECT_CRON=1` on the Test web env only  
   - Do **not** add vercel.json cron until Live activation  
   - Invoke with `Authorization: Bearer $CRON_SECRET`  
   - With DB flag false → claim returns `[]` / collect returns `auto_collect_disabled`  
   - Preview deployments must refuse (`preview_isolation`)

6. **Leave disabled**  
   After fixtures: set `commission_auto_collect_enabled=false`, unset `WORKER_COMMISSION_AUTO_COLLECT_CRON`, delete disposable workers/invoices/PMs, remove Test flag enablement.

## Out of scope for this plan

- Production SQL on `hfnymqjrbppculcofaag`  
- Live Stripe keys / Live flag flips  
- Real payments, EAS builds, TestFlight, OTA  
- Registering `/api/internal/worker-commission-auto-collect` in `vercel.json`
