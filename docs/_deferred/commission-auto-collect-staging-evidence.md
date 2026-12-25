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
| Native app completion of bank authentication | Pass on iPhone simulator + Expo Go + Test backend (see below) |
| `WORKER_COMMISSION_COLLECT_SECRET` auth | Pass (wrong bearer → 401) |
| Native consent, SetupIntent, and server authorization | Pass on iPhone simulator + Expo Go + Test backend |
| Tagged invoice issued through `review_timesheet` as `charge_on_issue` | Pass on Test backend |
| Durable runner isolated Test collection | Pass on Test backend (`requires_action`, then gates restored off) |
| Authorization revocation makes a later invoice `manual` | Pass on iPhone simulator + Expo Go + Test backend |

## Native Test e2e — iPhone simulator + Expo Go + Test backend

These five passes are **iPhone 17 Pro Simulator + Expo Go + Metro + Bridge-Hive-Test**. They are not TestFlight, physical-device, or production proof. Build 17 finished from `92eafb9` and was not submitted. The current TestFlight binary is build 16 from `2ceac60`.

- Disposable worker `e8404448-4e1d-4ba3-a162-9efbe319f652` completed native consent and SetupIntent. Server authorization recorded for that worker.
- Invoice A `WCI-2026-000004` / `677ecb60-2fb0-42de-a088-33b8c70ad78d` issued by `review_timesheet`, `collection_policy=charge_on_issue`, due exactly 10 days after issue, left open with no PaymentIntent.
- After the saved card was updated to the always-authenticate Test card `3184`, invoice B `WCI-2026-000005` / `a57d3a38-27b0-4556-9fae-6f4705028985` was issued the same way while the Test flag was temporarily on. The durable runner claimed only that fixture job and returned `requires_action`. Flag restored off immediately afterward.
- Native Complete payment reused `pi_3Up60d3ZYSqlPZwg0junUBEi`. Stripe 3DS challenge authenticated. Settlement came from signed webhook event `evt_3Up60d3ZYSqlPZwg0RNsAhwi` (`payment_intent.succeeded` → `worker_invoice_events.payment_confirmed`). Invoice B `paid_at` `2026-12-21T12:58:14.434351+00:00`. Search found one PaymentIntent for that invoice.
- Native withdraw set `revoked_at` `2026-12-21T12:59:43.681726+00:00`. Subsequent invoice C `WCI-2026-000006` / `9638a1a6-437b-418d-b952-c39115b95ba5` issued by `review_timesheet` with `collection_policy=manual` and no auto-collect job.

## Cleanup / flags

- Earlier tagged smoke fixtures were voided (invoice delete trigger preserved; events/attempts retained).
- The 21 Dec simulator fixtures remain on Bridge-Hive-Test: invoice A open, invoice B paid, invoice C open/`manual`.
- No pending or processing auto-collect jobs remain.
- Bridge-Hive-Test `platform_settings.commission_auto_collect_enabled` is **false**; `is_commission_auto_collect_enabled()` returned false on 21 Dec 2026.
- Effective runner gate: source refuses unless `WORKER_COMMISSION_AUTO_COLLECT_CRON=1`; `vercel.json` does not register the route; the staging web env leaves that variable unset. A free local port is not the gate proof.
- Vercel production environment variables were not re-read in this checkpoint because the Vercel CLI is logged out.

## Explicitly deferred

- Production SQL on `hfnymqjrbppculcofaag`
- Live Stripe / Live flag activation
- Vercel production promotion / EAS / TestFlight / OTA
- Production activation proposal after this Test evidence
