# Native staging readiness — Bridge-Hive-Test

**Status:** source checkpoint prepared; EAS/TestFlight/OTA **not** started.  
**Profile:** `staging-bridge-hive-test`  
**Project:** Bridge-Hive-Test `egtpiprwqgmkogthkmew`  
**Collection:** `commission_auto_collect_enabled` remains **off**; runner cron unset.

## Payment mode

`EXPO_PUBLIC_STRIPE_PAYMENTS_MODE=staging` uses live-lane commission-invoice edge functions (`create-worker-invoice-payment-sheet`, setup/confirm/collect, `stripe-webhook`) with Stripe **test** publishable keys. It is **not** the separate sandbox-invoice lane (`create-sandbox-worker-invoice-payment-sheet`).

Staging configuration fails closed unless:

- `EXPO_PUBLIC_SUPABASE_URL` is Bridge-Hive-Test (`egtpiprwqgmkogthkmew`)
- publishable key starts with `pk_test_`

Production Supabase (`hfnymqjrbppculcofaag`) and `pk_live_` are rejected for this mode.

## EAS environment caveat

Custom EAS environments require Production/Enterprise. This profile therefore uses the default **`development`** Expo Services environment for client public keys.

**The EAS `development` environment now contains Bridge-Hive-Test configuration** (Test Supabase URL, matching anon/publishable key, `pk_test_`, mode `staging`). Future **development-client** builds that pull the `development` environment must **not** be mistaken for production or production-preview binaries. Preview/production EAS environments remain separate; `testflight-sandbox` still uses `preview` (historically production Supabase).

Server secrets (`sk_`, `rk_`, `whsec_`, service role, `WORKER_COMMISSION_COLLECT_SECRET`) must never enter the mobile bundle or EAS client env.

## Collector auth

`collect-worker-invoice-commission` is deployed with `verify_jwt=false` so the runner can call it with a dedicated secret. That is acceptable **only** while `WORKER_COMMISSION_COLLECT_SECRET` (or service-role bearer) authentication remains enforced server-side. That secret must never enter the mobile app.

## Intended iOS build image / toolchain

Recorded on the profile (no automatic upgrade):

| Setting | Value |
| --- | --- |
| Expo SDK | 54 (`apps/worker-mobile` → `expo ~54.0.36`) |
| EAS `ios.image` | `sdk-54` |
| Expo infrastructure mapping (docs, as of 2026-11-09) | `macos-sequoia-15.6-xcode-26.0` · Xcode **26.0** (17A324) |
| Alias note | Profile does **not** use `latest` (which may track newer Xcode images) |

### Apple SDK / ITMS-90725

Verified against [Apple Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/) (checked 2026-12-17):

- **Since 2026-04-28:** App Store Connect uploads must be built with **Xcode 26 or later** using an **iOS 26** (or peer) SDK.

The pinned `sdk-54` → Xcode 26.0 image is **aligned with that current minimum**. This does **not** claim ITMS-90725 is permanently resolved from Expo defaults alone:

- Historical App Store Connect warning (v0.1.0 / build 10) remains on record.
- Confirm the **actual** image/Xcode in the authorized build’s “Spin up build environment” log before upload.
- Do **not** force `latest` / Xcode 27 images without a separate authorization (Expo notes scene-lifecycle constraints on Xcode 27 images).
- Re-check Apple’s page before each later authorized upload; if Apple raises the floor again, document the gap and plan an explicit toolchain change — no automatic upgrade in this checkpoint.

## Build command (do not run until authorized)

```bash
cd apps/worker-mobile && eas build --profile staging-bridge-hive-test --platform ios
```

## Out of scope here

- Reapplying SQL / production migration  
- Starting EAS, TestFlight submit, OTA, merge, or production changes  
- Enabling auto-collect or runner cron  
