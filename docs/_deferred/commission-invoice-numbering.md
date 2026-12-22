# Commission invoice numbering

**Status:** applied to Bridge-Hive-Test `egtpiprwqgmkogthkmew` only. Production remains unapplied.  
**Do not apply** `supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql` to production without explicit approval.  
**Do not apply numbering changes to production** as part of Test verification.  
**Do not run a database push.**  
**No native rebuild is required.** Mobile, admin, PDFs, emails, receipts and Stripe metadata already render the stored `invoice_number`.  
**Test evidence:** `commission-invoice-numbering-test-evidence.md`.

## Series

- Production live invoices: `BH-INV-1000`, `BH-INV-1001`, continuing upward.
- Test live and sandbox invoices: `TEST-BH-INV-1000`, `TEST-BH-INV-1001`, continuing independently.
- One company-wide issuer series, shared across workers. No per-worker restart and no annual reset.
- Numbers are allocated server-side when the invoice row is issued, not when a payment is attempted or completed.
- Historical `WCI-YYYY-######`, staging `STG-*` and old `TEST-YYMMDD-*` numbers stay unchanged and remain searchable.
- App Review `DEMO-INV-*` / `DEMO-RCP-*` references stay separate.
- Receipt numbering stays `WCR-YYYY-######`.

## Gaps

Allocation is atomic and unique. It is not gapless. A rolled-back issuance, a failed insert after allocation, or a concurrent retry that loses the timesheet unique race can consume a number that is never shown. Paid and voided invoices keep their number. Issued numbers are never recycled.

## Test-only verification plan (executed 23 Dec 2026)

Target: Bridge-Hive-Test `egtpiprwqgmkogthkmew` only. Keep collection flags off. Do not create a Live charge. Do not apply this package to production `hfnymqjrbppculcofaag`.

1. Record current Test invoice numbers, UUIDs, amounts, due dates, payment references and receipt relationships. Confirm `worker_invoice_number_series` is absent and live issuance still returns `WCI-...`.
2. Apply `supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql` by direct SQL on Bridge-Hive-Test only.
3. Set the Test live series:
   ```sql
   update public.worker_invoice_numbering_config
   set live_series_key = 'test', updated_at = now()
   where singleton;
   ```
4. Confirm historical rows are unchanged, including `WCI-2026-000004` through `WCI-2026-000006` and existing `STG-*` fixtures.
5. Issue the first new Test invoice from an approved disposable timesheet. Expect `TEST-BH-INV-1000` unless a previous Test issuance already consumed that series.
6. Issue a second new Test invoice. Expect the next `TEST-BH-INV-` number.
7. Retry issuance for the first timesheet. Expect the same invoice UUID and number, and no extra invoice row.
8. Search admin finance for the new `TEST-BH-INV-` number and for an old `WCI-` number. Both must return.
9. Open the stored invoice in admin and, if a Test worker session is available, in the existing worker app. Confirm the stored reference, with no native rebuild.
10. If document snapshots are already enabled on Test, confirm invoice PDF, email copy and receipt invoice reference use the stored number. Receipt number remains `WCR-...`.
11. Confirm Stripe Test metadata `bridge_hive_invoice_number` uses the stored number. Do not create a second Stripe Invoice or charge to implement numbering.
12. Void one newly issued Test invoice. Confirm the number is retained and the next issuance does not reuse it.
13. Optional concurrency check: issue two different approved timesheets at the same time. Expect two distinct `TEST-BH-INV-` numbers.
14. Confirm production `next_worker_invoice_number()` still returns `WCI-...` and production has no `worker_invoice_number_series` table.

Rollback on Test only, if needed: `supabase/deferred_migrations/20261222223000_commission_invoice_numbering.rollback.sql`. Already issued `TEST-BH-INV-*` numbers stay as stored.
