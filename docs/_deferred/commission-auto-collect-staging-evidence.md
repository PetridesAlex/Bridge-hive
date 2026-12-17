# Commission auto-collect — Bridge-Hive-Test staging evidence

**Status:** staging verification recorded; production migration remains deferred.  
**Project:** Bridge-Hive-Test `egtpiprwqgmkogthkmew` only  
**Branch:** `feat/commission-auto-collect-manual-retry`  
**Stripe:** test mode only · collection flag left **off** · runner cron **unset**

This document records completed staging evidence. It is **not** Live activation approval.

## Accurate settlement evidence

### First payment-script run (insufficient as webhook proof)

Fail→manual recovery and a second auto-success charge were exercised, but invoice `paid` rows were written via **direct** `apply_worker_invoice_provider_event` RPC using synthetic `evt_staging_*` IDs. Those rows are **not** Stripe Destination delivery evidence.

| Invoice | Synthetic provider_event_id | Stripe PaymentIntent |
| --- | --- | --- |
| `STG-AC-1797510423285` | `evt_staging_paid_*` | `pi_3UndmJ3ZYSqlPZwg1ClWfOAP` |
| `STG-AC-OK-1797510452922` | `evt_staging_auto_ok_*` | `pi_3UndmW3ZYSqlPZwg0CqZqenv` |

### Webhook Destination delivery (qualifying settlement)

Automatic collect created `pi_3UndwC3ZYSqlPZwg1SeQn10u`. Stripe emitted `payment_intent.succeeded` as:

- **Stripe event ID:** `evt_3UndwC3ZYSqlPZwg1xjysGvl`
- **Handler:** Test project `stripe-webhook`
- **DB result:** `worker_invoice_events.event_type = payment_confirmed` with that same `provider_event_id`
- **Invoice:** `STG-CASE-webhook_settle-1797511050665` / `82dcc1b3-e540-4e91-9ef5-a91634e0dd16` (later voided for cleanup; `paid_at` retained)

Duplicate delivery of the same Stripe event returned `status: duplicate`.

Out-of-order `payment_intent.payment_failed` after settlement returned `failure_ignored_settled` (invoice not reopened).

## Manual recovery vs automatic PaymentIntent

After automatic hard decline, Stripe left the auto intent in `requires_payment_method`. Manual recovery (script path) used a **new** succeeded PaymentIntent for the same invoice metadata because the declined intent was not re-confirmed with the replacement card in that script. The declined intent was later **canceled** so it cannot collect alongside the success.

**Product endpoint (source):** `create-worker-invoice-payment-sheet` claims the shared invoice attempt lease (when the deferred RPC exists), **reuses** recoverable intents (`requires_payment_method` / `requires_confirmation` / `requires_action`), and only creates a replacement after canceling superseded recoverable peers under that lease.

## Case matrix

| Case | Result |
| --- | --- |
| Collect while flag off | `skipped: auto_collect_disabled` |
| Auto hard decline → recovery path | Exercised (see settlement caveat above for first run) |
| Real Stripe webhook settle | Pass (`evt_3UndwC3ZYSqlPZwg1xjysGvl`) |
| Duplicate webhook | Pass (`duplicate`) |
| Out-of-order failure after paid/void | Pass (`failure_ignored_settled`) |
| Auto/manual concurrency (lease) | Pass (`PAYMENT_ATTEMPT_IN_FLIGHT`) |
| Repeated idempotent manual claim | Pass (same attempt id) |
| Manual lease claim | Pass (`mode=manual`) |
| SCA / `authentication_required` detection | Pass (collect returned `authentication_required`, attempt `requires_action`) |
| Native app completion of bank authentication | **Pending** (not exercised on device) |
| `WORKER_COMMISSION_COLLECT_SECRET` auth | Pass (wrong bearer → 401) |

## Cleanup / flags

- Tagged fixtures voided (invoice delete trigger preserved; events/attempts retained).
- Pending auto-collect jobs on tagged fixtures marked `skipped`.
- `is_commission_auto_collect_enabled()` left **false**.
- `WORKER_COMMISSION_AUTO_COLLECT_CRON` left unset; not registered in `vercel.json`.

## Explicitly deferred

- Production SQL on `hfnymqjrbppculcofaag`
- Live Stripe / Live flag activation
- Vercel production promotion / EAS / TestFlight / OTA
- Native SCA completion UX verification
