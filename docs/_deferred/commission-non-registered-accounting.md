# Commission non-registered accounting treatment

**Date:** 24 December 2026  
**Accounting source SHA:** `a85f1ac6d890c642546307fdfb7d8a326869a73e`  
**Owner-approval source SHA:** recorded in `commission-auto-collect-production-manifest.md`  
**Status:** Owner approved Live non-registration on 24 December 2026. Source configuration is `non_registered_approved`. Production SQL/config remain unapplied. Test config remains `unconfigured`.  
**Do not apply** `supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql` to production without explicit approval.  
**Test evidence:** `commission-accounting-test-evidence.md`  
**Do not apply for VAT registration in this task.** Production issuance stays blocked.

## Owner-reported facts

These statements were reported by the owner/user. They are not independently verified tax eligibility:

- The company currently has no VAT number and has not started trading.
- Reported turnover is below the general registration threshold.
- Commission is 17% total, inclusive of VAT where applicable, rather than VAT being added above it.

No VAT registration application was made. No tax portal was accessed.

## Accounting states

The source now distinguishes:

| Status | Meaning | Accounting readiness |
| --- | --- | --- |
| `unconfigured` | Unknown / not approved | Blocked |
| `registration_pending` | Registration pending | Blocked |
| `non_registered_approved` | Explicitly approved non-registration | Ready without a VAT number |
| `registered_approved` | Registered, with approved number, rate and effective date | Ready only when those fields are present |

An empty VAT-number field never selects non-registration. After the 24 December 2026 owner approval, Live source configuration is:

- `COMMISSION_LIVE_ACCOUNTING_CONFIG.status = non_registered_approved`
- VAT number `null`
- VAT rate `null`
- VAT effective date `null`

See `commission-owner-accounting-approval.md`. Production database configuration is still unapplied.

## Document behaviour

Approved non-registered invoices and receipts:

- Keep the existing 17% total and rounding
- Do not add VAT above the commission
- Do not show a fabricated VAT number
- Do not label the treatment zero-rated or VAT-exempt
- Show non-registration / no-VAT-charged wording in English and Greek
- Keep invoice total, receipt amount, email amount and app commission figures equal to the stored 17% commission

Future approved VAT registration:

- Splits net commission and VAT inside the existing 17% total
- Uses the approved rate and effective date
- Freezes those values on the issue-time snapshot
- Does not rewrite existing invoices, receipts or snapshots

The 10-calendar-day deadline, authorization, payment recovery and signed-webhook settlement rules are unchanged.

## Deferred SQL

`supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql`  
SHA-256: `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742`

This package creates an unconfigured accounting config row, adds nullable snapshot tax columns when document snapshots exist, and freezes treatment only on new snapshots. Existing snapshots are returned unchanged. Apply only after the documents package, and only with separate approval. Applying the documents package afterwards would replace the snapshot function and must not be done without re-applying this accounting package.

## Verification

Focused unit tests cover readiness states, inclusive VAT reconciliation, and English/Greek PDF and email wording. Local non-registered sample previews were written. Existing paid Test invoice snapshots and preview artifacts were left unchanged. No payment test was rerun and no email was sent.

The accounting migration was later applied to Bridge-Hive-Test only. Test config was restored to `unconfigured`. See `commission-accounting-test-evidence.md`.
