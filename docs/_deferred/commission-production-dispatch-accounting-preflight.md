# Production document-dispatch accounting preflight

**Date:** 28 December 2026  
**Deployed release SHA inspected:** `36ab40f4610a956a5245c47889c1141dba78d16f`  
**Production project:** `hfnymqjrbppculcofaag`  
**Mode:** source trace plus read-only production accounting verification  
**No invoice issuance, snapshot create, delivery claim, Resend call, Stripe object, gate enablement, merge or deploy.**

## Root cause

The release-report statement was accurate for the deployed source, and it was not merely the email-dispatch Off gate.

Deployed `apps/web/app/api/internal/worker-invoice-documents/route.ts` authenticates, then checks `WORKER_INVOICE_DOCUMENT_EMAIL_CRON`, then calls `resolveDocumentDispatchScope()`.

In deployed `apps/web/lib/documents/targeted-dispatch.ts`, any production Supabase URL returned:

```
isBridgeHiveProductionSupabaseUrl(supabaseUrl)
→ 403 production_issuance_blocked_pending_accounting_configuration
```

That condition did not read:

- `COMMISSION_LIVE_ACCOUNTING_CONFIG`
- `productionDocumentIssuanceBlockers()`
- production `commission_accounting_config`

It was an unconditional stale source guard left from the period before owner-approved production accounting configuration.

Unauthenticated HTTP 401 checks did not establish accounting readiness.

## Approved accounting resolution

Source Live configuration on the deployed SHA:

- `status = non_registered_approved`
- `vatNumber = null`
- `vatRateBps = null`
- `vatEffectiveDate = null`

`commissionAccountingReadiness()` and `productionDocumentIssuanceBlockers()` were already ready with no blockers. Empty VAT fields alone still leave `unconfigured` blocked.

Read-only production query on 28 December 2026:

- `commission_accounting_config.status = non_registered_approved`
- VAT number, rate and effective date null
- collection flag still `{enabled: false, policy: charge_on_issue}`
- document deliveries `0`
- `WCI-2026-000002` still `open`

Vercel Production still has `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` unset.

## Accounting readiness versus dispatch gate

| Check | State |
| --- | --- |
| Source accounting readiness | Ready: approved non-registration |
| Production database accounting | Ready: `non_registered_approved`, VAT fields null |
| Deployed dispatch accounting preflight | Blocked by the stale production URL guard |
| Email dispatch gate | Off: `WORKER_INVOICE_DOCUMENT_EMAIL_CRON` unset |
| Collection | Off |

Accounting can be ready while email dispatch remains separately gated Off.

## Local correction in this branch

The production URL guard now runs `productionDocumentDispatchAccountingPreflight()`:

- Source Live config and production database config must both be ready
- The two configs must match
- Approved non-registration with empty VAT fields passes
- Missing, unconfigured, pending, empty-VAT-only and incomplete registered treatment remain blocked
- Email dispatch remains separately gated by `WORKER_INVOICE_DOCUMENT_EMAIL_CRON`
- Document authentication and private storage are unchanged
- Existing snapshots remain immutable

This correction is not merged or deployed by this document.
