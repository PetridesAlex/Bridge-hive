# Commission accounting — owner approval

**Date:** 24 December 2026  
**Owner-approval source SHA:** `a6b19c840d0d74e41e2bc2dd81915a66a6c365e5`  
**Recorded as:** owner-approved Live accounting treatment  
**Not recorded as:** independently verified tax eligibility

## Owner confirmation

The owner explicitly confirmed:

> BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.

If VAT becomes applicable later, it is included within the same 17% total, not added on top.

No VAT registration or effective date was invented. No tax portal was accessed. No VAT registration application was made.

## Approved wording

English:

> BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.

Greek:

> Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ. Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια. Η προμήθεια 17% είναι το συνολικό πληρωτέο ποσό.

## Source configuration prepared

`COMMISSION_LIVE_ACCOUNTING_CONFIG`:

```
{
  status: 'non_registered_approved',
  vatNumber: null,
  vatRateBps: null,
  vatEffectiveDate: null
}
```

Empty VAT fields still do not select non-registration by themselves. Unknown and pending states remain blocked. TIN `60418646N` is not a VAT number.

## What this approval does not do

- It does not apply production SQL or update production `commission_accounting_config`.
- It does not lift `production_issuance_blocked_pending_accounting_configuration`.
- It does not rewrite existing invoices, receipts or snapshots.
- It does not treat Bridge-Hive-Test fixture approval as Live company approval. Test config remains `unconfigured`.
- Commission remains 17% (`1700` bps). Invoice due period remains 10 calendar days.
