# Commission invoice numbering — Bridge-Hive-Test evidence

**Date:** 23 Dec 2026  
**Target:** Bridge-Hive-Test `egtpiprwqgmkogthkmew` only  
**Production:** `hfnymqjrbppculcofaag` left untouched  
**Source:** `d2777f14f38bfd10db49a342de6efe138a18ad2e`  
**Migration:** `supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql`  
**SHA-256:** `08dcabf578d32fae66161dd9cb2d1f23f1a0ee36250d3060fb99a2e2b48b1704`

Applied by direct SQL to Test. No `db push`. Earlier Test migrations were not reapplied.

## Pre-apply

- Test `worker_invoice_number_series` was absent.
- Test `next_worker_invoice_number()` still generated `WCI-YYYY-######`.
- Test `create_financial_snapshot` still allocated through `next_worker_invoice_number()`.
- Historical Test invoices: `WCI-2026-000004`–`000006` plus existing `STG-*` fixtures.
- Receipts: `WCR-2026-000001` / `WCR-2026-000002`. Receipt sequence last value `2`.
- `commission_auto_collect_enabled.enabled = false`.
- Test web env did not set `WORKER_COMMISSION_AUTO_COLLECT_CRON`.
- Production still WCI; numbering table absent; one invoice `WCI-2026-000002`.

## Apply

- Direct SQL apply to `egtpiprwqgmkogthkmew` succeeded.
- Series seeded: production `BH-INV-` next `1000`; test `TEST-BH-INV-` next `1000`.
- Test live series set to `test`.
- Production numbering table remained absent; production generator remained WCI.

## SQL tests

Local Docker/psql were unavailable. Hosted Test has pgTAP.

The original file uses `\ir`, which the hosted SQL runner does not support. The same 18 assertions were run on Test inside a transaction and rolled back, without reapplying the migration.

First hosted pgTAP run: 17/18. Assertion 18 raised `23505` as intended; pgTAP `throws_ok` needed the unique-constraint error message. After that focused test fix, hosted pgTAP passed 18/18. Rollback left both series at `1000` and `live_series_key = test`.

Jest: web numbering 4/4, plus live snapshot render of `TEST-BH-INV-1000`; worker PDF filename tests 8/8.

## Tagged fixtures

Tag: `CIN-NUM-20261223`. Org `CIN-NUM-20261223 Hospital`. Workers A/B. Issuance through `review_timesheet`. No Live charge. No collection activation. Document emails stayed `pending` to `@bridgehive.test` addresses; none were sent.

| Reference | UUID | Worker | Status | Notes |
| --- | --- | --- | --- | --- |
| `TEST-BH-INV-1000` | `b78eb6ba-c82d-41ff-bed0-fc4bf23c7521` | A | open | first new Test invoice |
| `TEST-BH-INV-1001` | `a3fb693c-9a81-4f62-ab28-60fd9c79763b` | B | open | issuer-wide, not per worker |
| `TEST-BH-INV-1002` | `7e9e15a3-6e19-4942-aaba-94ec4cc1dedb` | A | void | number retained after void |
| `TEST-BH-INV-1003` | `93b6b034-681f-4d31-ba66-98bb825f1c04` | B | open | concurrent issuance |
| `TEST-BH-INV-1004` | `baf1eacc-8ff3-41ef-aba4-4e3265e6f1bc` | A | open | concurrent issuance |
| `TEST-BH-INV-1005` | `a8a33038-0aab-458b-a1b4-faf1978f2802` | A | open | next after void; `1002` not reused |

Retry of the first timesheet returned the same UUID and `TEST-BH-INV-1000`, with one invoice row.

Each new invoice: `collection_policy=manual`, commission `3188` at `1700` bps, gross `18750`, due 10 days after issue, no PaymentIntent.

## Consistency

- Document snapshots stored the same `TEST-BH-INV-*` values.
- PDF lines/layout and invoice-issued email subject/body rendered `TEST-BH-INV-1000` from the live Test snapshot.
- Admin finance list, search and detail on a Test-configured local web session showed `TEST-BH-INV-1000`–`1005`, and search still returned `WCI-2026-000004`.
- Worker invoice detail reads stored `invoice_number`. REST returned `TEST-BH-INV-1000` for the first fixture. The emulator still has the production review APK, so no Test worker-app session was used.
- Payment functions still copy stored `invoice.invoice_number` into Stripe metadata. No new charge was created to implement numbering.

## Unchanged rules

- Historical WCI/STG numbers, UUIDs, amounts, due dates and PaymentIntents unchanged.
- Receipts remain `WCR-2026-000001` / `WCR-2026-000002`; receipt sequence still `2`.
- Old `worker_invoice_number_seq` last value still `6`.
- Allocator source has no yearly reset.
- Issued numbers remain immutable (`INVOICE_SNAPSHOT_IMMUTABLE`).

## Final gate state

- Test numbering applied; live series `test`; next Test value `1006`.
- Production numbering unapplied; still WCI.
- Collection flag false; hosted collect cron unset.
- No production SQL/deployment, Live charge, new build, OTA, store upload or collection activation.
