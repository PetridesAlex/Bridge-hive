# Commission invoice / receipt / email — Bridge-Hive-Test evidence

**Date:** 23 Dec 2026  
**Target:** Bridge-Hive-Test `egtpiprwqgmkogthkmew` only  
**Production:** `hfnymqjrbppculcofaag` left untouched  
**Starting saved source:** `fc9dd40e2258f7718ff2f4261927fd06e2859258`  
**Dispatch guard:** `51ccdd5be44cb38e06ab002b43fb37ce30afab1b`  
**Approved mailbox:** `petridesalexeu@gmail.com`

Numbering, document and auto-collection migrations were not reapplied. The Test invoice counter was not reset. Financial records were not deleted.

## Isolation

- Local Test web ran from a clean worktree of `51ccdd5` on port 3012.
- Process env host: `egtpiprwqgmkogthkmew`. Stripe mode `test`, secret prefix `sk_test_`.
- Stripe PaymentIntent and webhook event `livemode=false`.
- Hosted Test `stripe-webhook` is enabled and signature-checked (`missing signature` without a Stripe signature).
- `create-worker-invoice-payment-sheet` is deployed on Test. `create-worker-invoice-checkout` is not deployed on Test.
- Metro on 8081 targeted Test with `EXPO_PUBLIC_STRIPE_PAYMENTS_MODE=staging`.
- Collection flag `commission_auto_collect_enabled.enabled = false`. Collect runner/cron unset.
- Document email cron unset except during the two targeted sends.
- Auth emails and global billing recipients were not changed.
- Workspace `apps/web/.env.local` still points at production and was not used for this Test run.
- Production numbering table remained absent. Production invoice remained `WCI-2026-000002` open.

## Targeted dispatch

Current claim is queue-wide. Nine unrelated pending deliveries existed before this run. A Test-only guard now requires an invoice id on Bridge-Hive-Test and can override the recipient only for that invoice and the approved mailbox.

Untargeted dispatch returned `targeted_invoice_required` and claimed nothing. The nine unrelated jobs stayed `pending`.

## Issuance

Tagged worker `CIN-E2E-20261223` / `751f1d68-0947-400e-adb6-b572b71889f6` / `cin.e2e.worker.20261223@bridgehive.test`. Fresh submitted timesheet `e2300000-0000-4000-8000-000000000301`. Issued through `review_timesheet`.

| Field | Value |
| --- | --- |
| Invoice | `TEST-BH-INV-1006` |
| UUID | `50930e7c-4677-4ca4-8f89-8416cc535b8f` |
| Status at issue | `open` |
| Collection policy | `manual` |
| Commission | `3188` minor at `1700` bps |
| Gross | `18750` |
| Issued / due | `2026-12-22 22:22:49Z` / `2027-01-01 22:22:49Z` (10 calendar days) |
| Snapshot tax | `unconfigured`, empty tax lines |
| Issuer | existing Test labels, `BRIDGEHIVE MEDICAL RECRUITMENT LIMITED` |
| Delivery | one `invoice_issued` row, stored recipient remained the tagged Test email |

Invoice PDF download: HTTP 200, filename `TEST-BH-INV-1006.pdf`. PDF text included `TEST-BH-INV-1006`, 17%, €31.88, and `Live accounting treatment is not configured. TIN is not a VAT number.`

Invoice email provider id: `01a29fda-a206-7497-ab92-d0c5814a7565`. Recipient override sent it to the approved mailbox. Stored delivery recipient remained the tagged Test email.

## Payment and receipt

Native PaymentSheet UI was not completed: computer-use refused password-field entry, and no new build was started. Payment used the existing Test `create-worker-invoice-payment-sheet` function, then one Stripe Test card confirmation. The invoice was not marked Paid by hand.

| Field | Value |
| --- | --- |
| PaymentIntent | `pi_3UpbXk3ZYSqlPZwg0Yl0tT5W` |
| PI status / livemode | `succeeded` / `false` |
| Amount | `3188` EUR |
| Charge | `ch_3UpbXk3ZYSqlPZwg0ph5tzas`, Visa `4242` |
| Search hits for this invoice | 1 |
| Signed webhook event | `evt_3UpbXk3ZYSqlPZwg0RbEBAq4` `payment_intent.succeeded`, `livemode=false` |
| Invoice event | `payment_confirmed` |
| Paid at | `2026-12-22 22:28:36.6849Z` |
| Receipt | `WCR-2026-000003` |
| Receipt invoice ref | `TEST-BH-INV-1006` / same UUID |

Receipt PDF download: HTTP 200, filename `WCR-2026-000003.pdf`. PDF text referenced `TEST-BH-INV-1006` and `WCR-2026-000003`. Card brand/last4 were not stored on the receipt row, so the PDF showed card details unavailable. Stripe itself recorded Visa 4242.

Payment-completed email provider id: `01a29fdf-97d3-799e-b873-b47dac32c285`. Attachments: `TEST-BH-INV-1006.pdf` and `WCR-2026-000003.pdf`.

No second invoice was created for this worker/timesheet. Receipt series continued from `WCR-2026-000002` to `WCR-2026-000003`. Test next invoice value is now `1007`.

## Email delivery vs inbox

Provider message IDs:

- Invoice: `01a29fda-a206-7497-ab92-d0c5814a7565`
- Receipt: `01a29fdf-97d3-799e-b873-b47dac32c285`

The configured Resend API key is send-only. `GET /emails/{id}` returned HTTP 401 `restricted_api_key`. Provider `last_event` could not be read.

Inbox confirmation, separate from provider retrieve:

- Approved mailbox received `BridgeHive — Commission invoice TEST-BH-INV-1006` at 12:23 AM with `TEST-BH-INV-1006.pdf`.
- Approved mailbox received `BridgeHive — Payment completed for TEST-BH-INV-1006` at 12:29 AM with both PDFs.

## Duplicate protection

- Retry `review_timesheet` on the approved timesheet raised `TIMESHEET_NOT_SUBMITTED`.
- Retry `create_financial_snapshot` left one invoice, same UUID/reference, next value still `1007`.
- `catch_up_worker_commission_documents` left one snapshot, one receipt, two delivery rows.
- Re-dispatch of the same invoice claimed 0 jobs. Attempt counts stayed 1. Provider ids unchanged.
- Unrelated pending queue remained 9.

## Native worker-app screen

A Test iOS Simulator session existed, signed in as the earlier STG worker. That session was signed out to reach the login screen. Native invoice/PDF/payment screens for `TEST-BH-INV-1006` were not verified. REST/PDF download is not native-app proof. No build was started.

## Final gate state

- Document email cron restored off. Recipient override unset.
- Collection flag false. Collect runner/cron unset.
- Test Next on 3012 stopped.
- Production untouched.
- No Live charge, hosted cron registration, new build, OTA, store upload or collection activation.
