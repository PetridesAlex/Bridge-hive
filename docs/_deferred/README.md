# Deferred release packages

These artifacts are **source-preserved** outside the active migration set.

| Package | Path | Status |
| --- | --- | --- |
| Worker self-service account deletion SQL | `migrations/20261113170000_worker_self_service_account_deletion.sql` | APPLIED 2026-12-15 by direct SQL (not in migration history) to Bridge-Hive-Test, then Bridge-Hive production. Ledger `worker_id` has no foreign key so the row survives Auth removal. |
| `delete-worker-account` Edge Function | `supabase/functions/delete-worker-account/` (the copy under `functions/` here is the pre-approval snapshot) | DEPLOYED 2026-12-15 to Bridge-Hive-Test and Bridge-Hive production. End-to-end deletion verified on Bridge-Hive-Test. |
| Maps coordinates SQL | (not copied; remains on dirty primary as `042_location_coordinates.sql`) | Deferred |
| Commission auto-collect + manual recovery | `../supabase/deferred_migrations/20261217120000_commission_auto_collect.sql` + edge/mobile/web source on `feat/commission-auto-collect-manual-retry` | Staging verified on Bridge-Hive-Test; **production migration deferred**. Evidence: `commission-auto-collect-staging-evidence.md`. Native staging profile readiness: `native-staging-bridge-hive-test-readiness.md` |
| Commission invoice documents, receipts and emails | `../supabase/deferred_migrations/20261222120000_commission_invoice_documents.sql` | Source prepared; **migration unapplied**. Email dispatch off. Plan: `commission-invoice-documents.md` |
| Isolated App Review demonstration access | `../supabase/deferred_migrations/20261222143000_app_review_demo_isolated_access.sql` | Source prepared; **migration unapplied**. Password reset not done. Plan: `app-review-demo-isolated-access.md` |
| Commission invoice numbering | `../supabase/deferred_migrations/20261222223000_commission_invoice_numbering.sql` | Applied to Bridge-Hive-Test only. **Production apply not authorized.** Evidence: `commission-invoice-numbering-test-evidence.md` |
| Payment method information card | worker-mobile Payment method screen | Local/Test preview only. **Installed TestFlight build 16 unchanged.** Evidence: `payment-method-info-card-preview-evidence.md` |
| Test-only targeted auto-collect claim | `../supabase/deferred_migrations/20261224110000_test_targeted_auto_collect_claim.sql` | Applied to Bridge-Hive-Test only. **Production apply not authorized.** |
| Physical TestFlight authentication | Test invoice `TEST-BH-INV-1007` | Physical TestFlight build 16 PASS. Collection left off. Evidence: `commission-physical-auth-testflight-evidence.md` |
| Commission issuer and Live tax-document review | `commission-issuer-tax-document-review.md` | Issuer identity matches the 24 Dec 2026 company documents. Owner later approved Live non-registration. Production issuance stays blocked. |
| Commission non-registered accounting treatment | `commission-non-registered-accounting.md` + `../supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql` | Applied to Bridge-Hive-Test only. Test config restored to `unconfigured`. Evidence: `commission-accounting-test-evidence.md` |
| Commission owner accounting approval | `commission-owner-accounting-approval.md` | Owner approved Live non-registration on 24 Dec 2026. Source config prepared. Production SQL/config unapplied. |
| Production Stripe secret verification | `commission-stripe-secret-verification.md` | Read-only. Both Live secret matches remain Unverified. Values were not read or printed. |

Do not move remaining deferred packages into `supabase/migrations/` or deploy them without an explicit approval scoped to that package.
