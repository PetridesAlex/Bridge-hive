# Commission auto-collect — production release manifest

**Status:** production schema reconciled read-only on 21 Dec 2026. Readiness rechecked read-only on 24 Dec 2026 and again on 28 Dec 2026. Owner approved Live non-registration on 24 Dec 2026 and source accounting configuration is prepared. Hosted webhook fingerprint matched on 28 Dec 2026. Live `STRIPE_SECRET_KEY` remains Unverified. Remaining deployment is not approved for execution.  
**Do not reapply SQL, repair migration history, merge, charge Live, enable cron, build, submit, or OTA from this document alone.**

Both collection gates must stay **OFF**:

- `platform_settings.commission_auto_collect_enabled.enabled = false`
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` unset, and the route absent from `vercel.json`

Document-email dispatch must also stay **OFF**:

- `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` unset, and the route absent from `vercel.json`
- Production issuance remains blocked pending a later production accounting-config update and a later production-issuance approval

## Saved source

- Branch: `feat/commission-auto-collect-manual-retry`
- Previous saved candidate SHA: `139dd150cd8627c6be1b35cdf85035be435be50a`
- Accounting source SHA: `a85f1ac6d890c642546307fdfb7d8a326869a73e`
- Test accounting verification SHA: `80f259ee2e4451460079fe0e6186c93d6c77142a`
- Owner-approval source SHA: `a6b19c840d0d74e41e2bc2dd81915a66a6c365e5`
- Documentation SHA: `5d291d76e5d687fb64c07dbfb6c96fc79ac11e6f`
- Pushed branch SHA: `8c697b9400a12cab701adc65e0f783ac4487faa4`
- PR: `#69` remains unmerged
- PR head and local candidate SHA: `8c697b9400a12cab701adc65e0f783ac4487faa4`
- Current production web deployment SHA: `a261263950dd13490565b98dfabfcd5b16636cdd` on `main`
- Saved design SHA: `77249109bb2675abbe98a7c07d12225b9887a83f`
- Saved SQL: `supabase/deferred_migrations/20261217120000_commission_auto_collect.sql`
- SHA-256: `e56e797b12d35593d1522934ace88ce5537cdcf24686fc62af639b861a518d64`

Deferred checksums confirmed unchanged on 28 Dec 2026:

| File | SHA-256 |
| --- | --- |
| `20261217120000_commission_auto_collect.sql` | `e56e797b12d35593d1522934ace88ce5537cdcf24686fc62af639b861a518d64` |
| `20261222120000_commission_invoice_documents.sql` | `edebd7fd787a3aab5f6c58fc39ac604cfbd03f965bbdb769c19f41f9a4ebbc2c` |
| `20261222223000_commission_invoice_numbering.sql` | `08dcabf578d32fae66161dd9cb2d1f23f1a0ee36250d3060fb99a2e2b48b1704` |
| `20261222223000_commission_invoice_numbering.rollback.sql` | `ec9062444f742d16bbc2dc1f606eb79792faba127de8e245d1d8bfc0f876d6d8` |
| `20261224110000_test_targeted_auto_collect_claim.sql` | `8f0864fdc49aabd094f48ca6050ce312742394f4feff42959b532b5d4504b17f` |
| `042_live_worker_invoice_payment_intent.sql` | `7a4dc137d6f0bcffe790dd5abfbc8f3181a1373917894859d929c5217b771692` |
| `20261224160000_commission_accounting_treatment.sql` | `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742` |

The App information source fix in `d39fd6e` is not in the installed TestFlight binary. Do not treat that SHA as a new production build.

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

24 Dec 2026 read-only recheck: production collection flag remains `enabled: false`, auto-collect jobs `0`, authorization rows `0`, and the single production invoice remains `WCI-2026-000002` / `open`. Numbering and document tables remain absent on production.

28 Dec 2026 read-only recheck: collection flag remains `{enabled: false, policy: charge_on_issue}`, auto-collect jobs `0`, active jobs `0`, authorization rows `0`, invoice count `1`. Invoice `WCI-2026-000002` remains `open`, `collection_policy` null, and still has no stored Stripe customer, Checkout Session or PaymentIntent id. Numbering series/config, document snapshots/receipts/deliveries, and accounting config remain absent. `worker_invoice_payment_attempts` remains present. `next_worker_invoice_number()` still exists and the invoice sequence `last_value` is `2`. Apply RPC remains the 8-argument signature without `p_livemode`. Migration-history still has no deferred commission rows.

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
- 24 Dec 2026 function list reconfirmed the same absences and versions. No function was deployed.
- 28 Dec 2026 function list: `stripe-webhook` v2 ACTIVE, `create-worker-invoice-payment-sheet` v4 ACTIVE. Setup, confirm and collect functions remain absent. No function was deployed.

Production secret names:

- Present: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- Absent: `WORKER_COMMISSION_COLLECT_SECRET`, `STRIPE_MODE`
- Secret values were not printed, rotated or overwritten.
- 28 Dec 2026 hosted fingerprints: `STRIPE_WEBHOOK_SECRET` **Match**; `STRIPE_SECRET_KEY` **Unverified**. See `commission-stripe-secret-verification.md`.

24 Dec 2026 signed-in Live Stripe Dashboard, account `acct_1UFsViKQjGM6fB3K` / Bridge-Hive App:

- Account status: Payments Active, Payouts Active. No active account tasks. Cartes Bancaires is Paused and is unused by this card-only flow.
- Cards are Enabled on the Default platform payment-method configuration.
- EUR Bank of Cyprus payout account is linked. Manual payouts are selected. Balance €0.00. No payouts displayed.
- Live API keys exist. A limited restricted key named for Supabase production was last used 17 Dec 2026. The stored Edge secret value and its current prefix were not read.
- Live Dashboard shows one Incomplete €31.88 PaymentIntent for production invoice `WCI-2026-000002`, created 15 Dec 2026, with live-lane metadata. Confirm attempts returned 400. No successful Live charge was created during this inspection. The production invoice row still has no stored Stripe customer, Checkout Session, or PaymentIntent id.
- Production webhook destination `Supabase production` is Active at `https://hfnymqjrbppculcofaag.supabase.co/functions/v1/stripe-webhook` and listens to the 7 required events. 28 Dec 2026 recheck: destination remains Active, no event deliveries were found, and the current signing-secret fingerprint **Matched** hosted `STRIPE_WEBHOOK_SECRET`. The signing secret was not rolled or overwritten.
- Dashboard session cannot call the Account API, so `charges_enabled` / `payouts_enabled` boolean fields were not retrieved as JSON. Account-status evidence above is the authenticated read-only substitute.

Production Vercel, 24 Dec 2026:

- Production `APP_PUBLIC_URL` is `https://bridgehive.app`
- Production public web payloads include the production Supabase ref `hfnymqjrbppculcofaag`
- Present: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CRON_SECRET`
- Absent: `STRIPE_SECRET_KEY`, `STRIPE_MODE`, `WORKER_COMMISSION_COLLECT_SECRET`, `WORKER_COMMISSION_AUTO_COLLECT_CRON`, `WORKER_INVOICE_DOCUMENT_EMAIL_CRON`
- `vercel.json` still registers only worker-push crons
- Secret values were not printed. Vercel CLI remained logged out; dashboard inspection was used.

28 Dec 2026 production Vercel recheck:

- Current production deployment is `a261263` on `main`, aliased to `https://bridgehive.app`
- Candidate `8c697b9` remains a Preview deployment for PR `#69`
- Production env names remain the same set listed above
- Absent: `STRIPE_SECRET_KEY`, `STRIPE_MODE`, `WORKER_COMMISSION_COLLECT_SECRET`, `WORKER_COMMISSION_AUTO_COLLECT_CRON`, `WORKER_INVOICE_DOCUMENT_EMAIL_CRON`
- `vercel.json` still registers only worker-push crons
- Collection, hosted cron and email dispatch remain off

Owner-approved Live source accounting is `non_registered_approved`, with no VAT number, rate, or effective date. TIN `60418646N` is not a VAT number. This approval is not independently verified tax eligibility. Production database accounting configuration remains unapplied. Production document/email issuance stays blocked. Empty VAT fields do not select non-registration. See `commission-owner-accounting-approval.md`, `commission-issuer-tax-document-review.md` and `commission-non-registered-accounting.md`.

### Non-registered accounting source

- Accounting source SHA: `a85f1ac6d890c642546307fdfb7d8a326869a73e`
- Deferred SQL: `supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql`
- SHA-256: `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742`
- Applied to Bridge-Hive-Test `egtpiprwqgmkogthkmew` only. Test config was restored to `unconfigured`. Evidence: `commission-accounting-test-evidence.md`.
- Production apply remains unauthorized. Production currently has no document snapshot tables and no accounting config table.
- Apply on production only after `20261222120000_commission_invoice_documents.sql`, and only with separate approval.
- Applying the documents package after the accounting package would replace the snapshot function and must not be done without re-applying the accounting package.
- Existing snapshots are returned unchanged. This SQL does not rewrite issued invoices or receipts.
- Test approval fixtures are not Live company approval. Test config remains `unconfigured`.
- Source Live configuration is now owner-approved `non_registered_approved`. See `commission-owner-accounting-approval.md`.

Owner approval recorded on 24 December 2026:

> BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.

If VAT becomes applicable later, it is included within the same 17% total, not added on top. Approved Greek wording is recorded in `commission-owner-accounting-approval.md`. This is not independently verified tax eligibility.

Still required later, and not done in this task:

1. After documents SQL, apply accounting SQL, then set production `commission_accounting_config` to `status = 'non_registered_approved'`, `vat_number` null, `vat_rate_bps` null, `vat_effective_date` null.
2. A later production-issuance approval that lifts `production_issuance_blocked_pending_accounting_configuration`.
3. Do not fabricate a VAT number. Do not label the treatment zero-rated or VAT-exempt. Do not add VAT above the 17% commission total.

Private Stripe verification, without printing values:

- Production `STRIPE_SECRET_KEY` is the intended Live key: **Unverified**. Method: hosted SHA-256 fingerprint is present; the intended Live key value was not available for a private compare or non-mutating Stripe API read. See `commission-stripe-secret-verification.md`.
- Production `STRIPE_WEBHOOK_SECRET` matches the Live webhook destination secret: **Match**. Method: private SHA-256 of the current Live destination signing secret compared with the hosted production fingerprint.

## Exact production approval payload

This payload is prepared only. It is not approved for execution by this document.

Keep PR `#69` unmerged until a later merge approval. Keep collection, hosted cron and email dispatch **OFF**.

Do **not**:

- Reapply `20261217120000_commission_auto_collect.sql`
- Apply `042_live_worker_invoice_payment_intent.sql`
- Apply Test-only `20261224110000_test_targeted_auto_collect_claim.sql` to production
- Repair migration history
- Rotate or overwrite Stripe secrets in this step
- Create a Live charge, send email, enable collection, build, OTA or submit

Required later production SQL, in this order, each with its own apply approval:

1. Numbering: `supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql`  
   SHA-256: `08dcabf578d32fae66161dd9cb2d1f23f1a0ee36250d3060fb99a2e2b48b1704`
2. Documents: `supabase/deferred_migrations/20261222120000_commission_invoice_documents.sql`  
   SHA-256: `edebd7fd787a3aab5f6c58fc39ac604cfbd03f965bbdb769c19f41f9a4ebbc2c`
3. Accounting **after documents**: `supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql`  
   SHA-256: `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742`

Exact later production accounting-config update, only after step 3:

```
status = 'non_registered_approved'
vat_number = null
vat_rate_bps = null
vat_effective_date = null
```

Required later functions / web release and server configuration:

- Set missing server-only `WORKER_COMMISSION_COLLECT_SECRET`. Confirm Live `STRIPE_SECRET_KEY` without printing values. `STRIPE_WEBHOOK_SECRET` fingerprint matched on 28 Dec 2026.
- Deploy `create-worker-payment-setup-sheet` and `confirm-worker-payment-authorization` with JWT verification on.
- Deploy `collect-worker-invoice-commission` with JWT verification off, still requiring service-role or collect-secret bearer.
- Redeploy `create-worker-invoice-payment-sheet` and `stripe-webhook` from the approved candidate.
- Deploy web including `/api/internal/worker-commission-auto-collect`. Do not add that path to `vercel.json`.
- Leave `WORKER_COMMISSION_AUTO_COLLECT_CRON` and `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` unset.
- Keep `platform_settings.commission_auto_collect_enabled.enabled = false`.

Existing incomplete Live payment reconciliation boundary:

- Production invoice `WCI-2026-000002` remains `open`.
- 28 Dec 2026 Live Dashboard still shows one Incomplete €31.88 PaymentIntent for that invoice, created 15 Dec 2026, payment method missing. Confirm attempts on 15 Dec 2026 returned 400. No successful Live charge was created during inspection.
- The production invoice row still has no stored Stripe customer, Checkout Session, or PaymentIntent id.
- Collection Off does not prevent a later manual Live PaymentSheet attempt. `create-worker-invoice-payment-sheet` can search Stripe by invoice metadata and reuse or cancel a reusable Live PaymentIntent.
- Before another manual Live attempt, separately approve one of: leave this incomplete PaymentIntent untouched and do not start another Live payment; or cancel/exclude that incomplete PaymentIntent so a later attempt cannot confirm or duplicate it. Do not complete it in this step.
- Do not reconcile, retry, cancel or complete that Live payment as part of this source save.

Collection, hosted cron and email dispatch remain off.

Order:

1. Keep the production collection flag false. Do not set `WORKER_COMMISSION_AUTO_COLLECT_CRON=1`. Keep `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` unset.
2. Apply numbering SQL, then documents SQL, then accounting SQL. Then apply the exact production accounting-config update above.
3. Privately confirm Live `STRIPE_SECRET_KEY` without printing values. `STRIPE_WEBHOOK_SECRET` fingerprint already matched on 28 Dec 2026; reconfirm only if that secret is later changed. Set the missing server-only secret `WORKER_COMMISSION_COLLECT_SECRET`.
4. Deploy `create-worker-payment-setup-sheet` and `confirm-worker-payment-authorization` with JWT verification on.
5. Deploy `collect-worker-invoice-commission` with JWT verification off, still requiring service-role or collect-secret bearer.
6. Redeploy `create-worker-invoice-payment-sheet` and `stripe-webhook` from this branch.
7. Confirm the Live webhook endpoint is production `stripe-webhook`, signature-verified, and subscribed to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `checkout.session.expired`, `charge.refunded`, and `charge.refund.updated`.
8. Deploy web including `/api/internal/worker-commission-auto-collect`. Do not add that path to `vercel.json`. Leave the cron variable unset. The runner prefers `WORKER_COMMISSION_COLLECT_SECRET` when it is at least 16 characters.
9. Reconfirm flag false, cron unset, email dispatch off, and collect skipped while disabled.
10. Ship a later production mobile binary only after separate build approval. Current production TestFlight build 14 does not contain the payment-method screen. Production public config must use the production Supabase URL, `EXPO_PUBLIC_STRIPE_PAYMENTS_MODE=live`, and a `pk_live_` publishable key.
11. Enable collection or email dispatch only after a separate activation approval. A later production-issuance approval is also required before lifting `production_issuance_blocked_pending_accounting_configuration`.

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

## Backup / restore for the later SQL release

28 Dec 2026: production PITR is disabled. Eight completed physical backups are available, latest `2026-12-28T01:05:15.881Z`. Dashboard restore of a selected physical backup remains the recovery path for the later SQL release. No backup was restored in this step.

## Exact later production approval

This payload remains prepared only. It is not approved for execution by this document.

1. Numbering SQL, checksum `08dcabf578d32fae66161dd9cb2d1f23f1a0ee36250d3060fb99a2e2b48b1704`
2. Documents SQL, checksum `edebd7fd787a3aab5f6c58fc39ac604cfbd03f965bbdb769c19f41f9a4ebbc2c`
3. Accounting SQL **after documents**, checksum `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742`
4. Production accounting config: `status = 'non_registered_approved'`, `vat_number` null, `vat_rate_bps` null, `vat_effective_date` null
5. Required server secrets: confirm Live `STRIPE_SECRET_KEY` privately; `STRIPE_WEBHOOK_SECRET` already fingerprint-matched; set `WORKER_COMMISSION_COLLECT_SECRET`
6. Functions/web release from candidate `8c697b9400a12cab701adc65e0f783ac4487faa4`, collection/cron/email still off
7. Verification: flag false, cron unset, email off, webhook destination unchanged, no Live charge
8. Rollback: flag false, cron unset, leave `vercel.json` without auto-collect, do not drop payment tables, do not reapply auto-collect SQL

Exclude auto-collect SQL reapplication, `042`, and the Test targeted claim. Keep PR `#69` unmerged. Keep collection, hosted cron and email dispatch **OFF**.
