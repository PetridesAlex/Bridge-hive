# Commission accounting treatment — Bridge-Hive-Test evidence

**Date:** 24 Dec 2026  
**Target:** Bridge-Hive-Test `egtpiprwqgmkogthkmew` only  
**Production:** `hfnymqjrbppculcofaag` left untouched  
**Starting saved source:** `49060cafbd94ff683d9ad6a3ea5e391d2f05c50c`  
**Saved verification source:** `80f259ee2e4451460079fe0e6186c93d6c77142a`  
**Migration:** `supabase/deferred_migrations/20261224160000_commission_accounting_treatment.sql`  
**SHA-256:** `d8e8930f816e01c4c6b37724f2a933c1e7d0d536765979dfb9b1cb6b627ad742`

Applied by direct SQL to Test. Documents, numbering and auto-collection migrations were not reapplied. Test approval fixtures were not used as Live company approval. Source Live configuration remained `unconfigured`.

## Pre-apply

- HEAD matched the saved source. Working tree contained only the untracked Expo stub `app.json`.
- Checksum matched the required SHA-256.
- Primary workspace CLI link points at production and was not used. Apply used the staging worktree with explicit `--remote=egtpiprwqgmkogthkmew`.
- Documents tables, snapshot function, receipt function and numbering series were already present on Test.
- `commission_accounting_config` was absent.
- Snapshot tax columns `tax_rate_bps`, `tax_effective_date`, `commission_net_minor` and `commission_vat_minor` were absent.
- Existing snapshots: 11, all `unconfigured`.
- Receipts: `WCR-2026-000001`–`000004`.
- Collection flag `enabled=false`. No pending or processing auto-collect jobs.
- Pending document deliveries: 11. Sent deliveries: 4. None were resent.
- Test numbering next value: `1008`.
- Invoice fingerprint `3df70ba5e59cccf747eb40855a69efa7`.
- Receipt fingerprint `39e156c33046c074ab492e2e2fa96ce4`.
- Snapshot fingerprint `30fa96d936a9e0c71468bab64d8f51d1`.
- `apply_worker_invoice_provider_event` remained the 8-argument signature.

## Apply

- Direct SQL apply to `egtpiprwqgmkogthkmew` succeeded.
- Config row inserted as `unconfigured` with empty VAT fields.
- New nullable snapshot tax columns added.
- Snapshot function replaced. Existing snapshots were not updated.
- After apply, original invoice, receipt and snapshot fingerprints were unchanged.
- RLS enabled. `anon` and `authenticated` cannot select the config table. `service_role` can select.

## Test-only fixture verification

Labelled Test-only configuration was applied only long enough to freeze temporary snapshots on historical STG invoices that previously had no snapshot. Those temporary snapshots were deleted afterwards. Test config was restored to `unconfigured`.

| Check | Result |
| --- | --- |
| Non-registration with a VAT number | Rejected by check constraint |
| Registered without a VAT number | Rejected by check constraint |
| Unconfigured freeze, empty VAT | `unconfigured`, VAT number null, VAT minor `0`, total `2720` |
| Pending freeze | `registration_pending`, VAT number null, total `2720` |
| Approved non-registration without VAT number | `non_registered_approved`, VAT number null, VAT minor `0`, net=total `2720` |
| Registered inclusive VAT at 19% | `registered_approved`, Test-only number `TEST-ONLY-CY99999999X`, net `2286` + VAT `434` = `2720` |
| Existing `TEST-BH-INV-1006` snapshot | Returned unchanged as `unconfigured` / `3188` |
| Existing receipts | `WCR-2026-000003` `3188` and `WCR-2026-000004` `425` remained unique |

Inclusive split used `round(total * 1900 / 11900)`.

## EN/EL wording from the frozen Test non-registered snapshot

Invoice PDF lines included:

- `VAT number: none — company is not VAT registered`
- `BridgeHive is not VAT registered.`
- `No VAT is charged on this commission.`
- `The 17% commission is the total amount payable.`
- `Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ.`
- `Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.`
- `Η προμήθεια 17% είναι το συνολικό πληρωτέο ποσό.`
- Amount `€27.20`

English invoice and receipt emails used `€27.20` and `No VAT is charged on this commission.` Greek invoice and receipt emails used `27,20` and `Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.` No zero-rated or VAT-exempt label was present. No VAT was represented as charged.

## Compatibility and restoration

- Existing paid Test snapshots and receipts were not rewritten.
- Receipt recording remained idempotent for the already settled Test invoices.
- Settlement RPC signature was unchanged. No new Stripe payment or manual Paid update was made.
- Focused Jest: accounting freeze, accounting model, documents, targeted dispatch and auto-collect settlement helpers, 44/44.
- After restoration: 11 original snapshots, 4 receipts, 11 pending deliveries, collection flag false, Test numbering still `1008`, accounting config `unconfigured`.
- Original invoice, receipt and snapshot fingerprints matched the pre-apply values.

## Compatibility notes

- Snapshot function replacement succeeded against the existing Test documents schema.
- Direct snapshot calls on historical STG invoices that lacked snapshots succeeded and were removed after evidence capture.
- No schema or function compatibility failure blocked Test apply or the existing receipt path.

## Final gate state

- Test accounting migration applied; Test config restored to `unconfigured`.
- At Test verification time, source Live configuration remained `unconfigured`. Later owner approval and source configuration are recorded in `commission-owner-accounting-approval.md`.
- Production accounting SQL unapplied. Production issuance stays blocked.
- Collection flag false. Hosted collect cron unset. Document-email dispatch off. Pending Test emails were not resent.
- No production SQL/configuration, secret change, merge, deployment, Live charge, email send, build, OTA or submission.
