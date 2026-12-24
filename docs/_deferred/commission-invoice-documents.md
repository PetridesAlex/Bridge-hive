# Commission invoice documents, receipts and emails

**Status:** source prepared locally. Migration is deferred and unapplied.  
**Do not apply** `supabase/deferred_migrations/20261222120000_commission_invoice_documents.sql` without explicit approval.  
**Do not reapply** the commission-auto-collect migration.  
**Email dispatch stays off.** `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` is unset. The route is not registered in `vercel.json`.

## Existing system reused

- Invoice authority remains `worker_commission_invoices`.
- Settlement remains the signed Stripe webhook and `apply_worker_invoice_provider_event`.
- Email provider remains Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`).
- No Stripe Invoice, Checkout payment link, subscription or Connect account is created for documents.

## Document rules

- Issue snapshots freeze invoice number, persisted totals, issuer identity, worker name and billing email.
- Issuer identity is BRIDGEHIVE MEDICAL RECRUITMENT LIMITED, company registration `HE 498387`, TIN `60418646N`, registered office `Αρχιεπισκόπου Μακαρίου Γ’ 237, DIANA HOUSE, 5ος όροφος, Διαμ./Γραφείο 518, 3105 Λεμεσός, Κύπρος`. Website and support remain `https://bridgehive.app` and `support@bridgehive.app`.
- TIN is recorded separately from VAT. No company VAT number is recorded. Invoices do not assume VAT registration, exemption or a zero rate.
- Live accounting treatment stays `unconfigured` until an approved configuration exists. Test and sample previews may show a labelled synthetic accounting fixture that is not approved Live tax treatment.
- 24 Dec 2026 company documents confirm the issuer identity and TIN `60418646N`. They do not establish VAT registration, non-registration, a VAT number, or approved commission tax treatment. See `commission-issuer-tax-document-review.md`.
- The accounting model can represent approved non-registration without a VAT number. Live configuration remains `unconfigured`. The accounting migration is applied on Bridge-Hive-Test only. See `commission-non-registered-accounting.md` and `commission-accounting-test-evidence.md`.
- Production email dispatch still refuses while the web backend is production.
- A receipt is created only when the invoice status becomes `paid`.
- Processing, `requires_action`, `requires_payment_method`, failed and cancelled payments do not create a paid receipt.
- Refunds stay on the existing refund event path and do not delete the original receipt.

## Email race rule

If payment settles before the original invoice email is sent, the invoice email uses paid wording and does not ask the worker to pay. The separate payment-completed email is still sent once. Original delivery is deduped by `invoice_id + kind + original`, not only by Stripe event id.

## Stripe receipts

Live PaymentSheet creation currently sets `receipt_email`. In Live mode that can trigger Stripe's own receipt even when Successful payments is off. This task does not add `receipt_email` and does not change Dashboard settings. Dashboard Successful payments was not inspected. Stripe `receipt_url` is optional and expires; it is not the BridgeHive receipt.

## Native dependency

View, download, share and print fallback use `expo-file-system`, `expo-linking` and React Native `Share`, which are already in the worker app. `expo-print` and `expo-sharing` are not installed. Adding them would require a new binary. No EAS build was started. Installed TestFlight build 16 does not include this source change.

## Test-only verification proposal (not executed)

1. Keep collection flag and runner gate off. Do not reset the disposable worker authorization.
2. Apply the deferred document migration to Bridge-Hive-Test only, after separate approval.
3. Render one existing unpaid Test invoice and one already-settled Test invoice read-only. Do not create a new bill for the preview.
4. Confirm the unpaid invoice is not rendered as paid.
5. Send one invoice email and, only for the settled invoice, one receipt email to one mailbox the owner explicitly confirms. Do not email the disposable worker address, production users, or a historical invoice list.
6. Repeat the same business event and confirm no second original delivery row.
7. Confirm a wrong worker token cannot download the document.
8. Leave production unchanged. Do not enable collection or cron.

## Delivery test

Prepared, not executed. Awaiting one explicitly confirmed mailbox. No email was sent.
