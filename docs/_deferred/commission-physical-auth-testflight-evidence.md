# Physical TestFlight authentication — Bridge-Hive-Test evidence

**Date:** 24 Dec 2026  
**Target:** Bridge-Hive-Test `egtpiprwqgmkogthkmew` only  
**Physical app:** TestFlight BridgeHive App `1.0 (16)`  
**Worker:** `751f1d68-0947-400e-adb6-b572b71889f6` / `cin.e2e.worker.20261223@bridgehive.test`  
**Saved design SHA:** `77249109bb2675abbe98a7c07d12225b9887a83f`  
**Result:** PASS

This is physical TestFlight evidence for one isolated Test authentication payment. It is not Live activation, production settlement, or a new build.

App information Build `1` / Channel `bare` was not used as installation proof. TestFlight itself confirmed `1.0 (16)`.

## Isolation

- CIN authorization remained active. Default Test card Visa `3184` stayed attached. Stripe customer and payment method `livemode=false`.
- Collection flag was off before the window. No pending or processing auto-collect jobs existed.
- Queue-wide claim was not used. Test claim function `claim_worker_invoice_auto_collect_job(uuid)` claimed only invoice `078461a9-6460-45a8-add4-fbe462c18cf4`.
- The Test flag was enabled only long enough for that one automatic attempt, then restored to `enabled=false` before physical completion.
- Hosted collect cron and document-email dispatch stayed off. `vercel.json` still has no collect or document-email cron.

## Fixture

Issued through `review_timesheet` while collection was still off.

| Field | Value |
| --- | --- |
| Tag | `CIN-AUTH-20261224` |
| Shift / assignment / timesheet | `f2410000-0000-4000-8000-000000000101` / `…201` / `…301` |
| Invoice | `TEST-BH-INV-1007` |
| UUID | `078461a9-6460-45a8-add4-fbe462c18cf4` |
| Commission | `425` minor at `1700` bps; gross `2500` |
| Issued / due | `2026-12-24 09:13:10.698196+00` / `2027-01-03 09:13:10.698196+00` |
| Collection policy | `charge_on_issue` |

Protected records left unchanged: paid `TEST-BH-INV-1006`, `WCI-2026-000004`. Test numbering next value is `1008`. Production series remains `1000`.

## Automatic attempt

One off-session Test collect of `TEST-BH-INV-1007` created:

- PaymentIntent `pi_3Uq86A3ZYSqlPZwg03jU541P`
- Status then `requires_payment_method`
- `livemode=false`
- Failure class `authentication_required`
- Job `9c5acd65-ea29-48d9-b9ef-c6757a5ab0b8` completed `failed` / `authentication_required`

## Physical completion

On TestFlight build 16, Stripe displayed the Test authentication screen. The tester completed the challenge and reported the invoice as Paid. Simulator or API confirmation was not substituted for that physical step.

Complete payment reused the same PaymentIntent. Three `payment_intent_initiated` rows all reference `pi_3Uq86A3ZYSqlPZwg03jU541P`. Search found one PaymentIntent for this invoice.

## Signed settlement

| Field | Value |
| --- | --- |
| PaymentIntent | `pi_3Uq86A3ZYSqlPZwg03jU541P` |
| PI status / livemode | `succeeded` / `false` |
| Charge | `ch_3Uq86A3ZYSqlPZwg0eYeJk1C`, succeeded, Visa `3184`, `livemode=false` |
| Charges for this PI | 1 |
| Stripe event | `evt_3Uq86A3ZYSqlPZwg050N8dLc` `payment_intent.succeeded`, `livemode=false` |
| Invoice event | `payment_confirmed` with that same `provider_event_id` |
| Paid at | `2026-12-24 09:21:00.432898+00` |
| Receipt | `WCR-2026-000004` / `bf1a0283-c738-4f71-becc-53df79541205` |
| Receipt invoice / PI | `TEST-BH-INV-1007` / `pi_3Uq86A3ZYSqlPZwg03jU541P` |
| Receipt count | 1 |

Hosted Test `stripe-webhook` still rejects an unsigned POST with HTTP 400 `missing signature`. Settlement used the real Stripe event id, not a synthetic `evt_staging_*` id. Invoice number and original due date were unchanged. No manual Paid update was applied.

## Final gates

- `commission_auto_collect_enabled.enabled = false`
- No pending or processing auto-collect jobs
- Historical skipped/failed jobs retained
- Document deliveries for this invoice remain `pending` (`invoice_issued`, `payment_completed`); none were sent
- No production write, Live charge, email send, new build, OTA, merge, or store submission
