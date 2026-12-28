# Production Stripe secret verification

**Date:** 28 December 2026  
**Project:** Bridge-Hive production `hfnymqjrbppculcofaag`  
**Mode:** read-only  
**Values printed:** none  
**Fingerprints printed:** none  
**Local env copies used as deployed-secret proof:** no

## Results

| Check | Result | Method |
| --- | --- | --- |
| Production `STRIPE_SECRET_KEY` is the intended Live key | Unverified | Hosted Edge secret metadata returned a 64-character SHA-256 hex fingerprint. The intended Live key value was not available from authorized private access, so a non-mutating Stripe API read and SHA-256 compare could not be completed. |
| Production `STRIPE_WEBHOOK_SECRET` matches the existing Live webhook destination secret | Match | The current signing secret of Live destination `Supabase production` was hashed privately with SHA-256 and compared with the hosted production `STRIPE_WEBHOOK_SECRET` fingerprint. |

## Production project and fingerprint format

- Linked CLI target: Bridge-Hive (`hfnymqjrbppculcofaag`) · production.
- `supabase secrets list --remote=hfnymqjrbppculcofaag --output-format json` returned `{message, secrets, target}`. Each custom secret has `name`, `updated_at` and `value`.
- For `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, `value` is 64 hexadecimal characters and is not a plaintext `sk_`, `rk_` or `whsec_` secret.
- Supabase Terraform provider `supabase_edge_function_secrets.secret_digests` documents that map as the SHA-256 hash of each secret value, as hex. Management API `GET /v1/projects/{ref}/secrets` still names the field `value`.
- Empirical format check: SHA-256 of the local Test secret and Test webhook secret matched the hosted production fingerprints for `STRIPE_TEST_SECRET_KEY` and `STRIPE_TEST_WEBHOOK_SECRET`. That check confirms the hosted field is a SHA-256 hex digest. It is not Live-secret verification.
- Unfiltered secrets responses were not printed or saved in Git.
- Present: `STRIPE_SECRET_KEY` (updated 15 Dec 2026), `STRIPE_WEBHOOK_SECRET` (updated 15 Dec 2026).
- Absent: `STRIPE_MODE`, `WORKER_COMMISSION_COLLECT_SECRET`.

## Live key inspection

Signed-in Live Stripe Dashboard, account `acct_1UFsViKQjGM6fB3K` / Bridge-Hive App:

- Two Live secret keys exist.
- Restricted key `Supabase production` is Limited, created 15 Dec 2026, last used 17 Dec 2026. Its note records use by Supabase Edge Functions on Bridge-Hive production.
- Standard Secret key is Full access, created 15 Sep 2026, last used never.
- Dashboard row actions for the restricted key are Copy key ID, Edit key, Manage access policy, Rotate key, Duplicate key, View logs and Expire key. Edit shows name, note and permissions only. The full secret is not re-displayed.
- No key was created, rotated, duplicated, expired or overwritten.

Authorized private stores inspected without printing values:

- `apps/web/.env.local` has no `STRIPE_SECRET_KEY`.
- `supabase/functions/.env.local` has Test Stripe secrets only.
- Stripe CLI config has the account id and no secret key.
- Workspace, Cursor project transcripts and home config contained no full Live secret-key candidate whose SHA-256 matched the hosted fingerprint.

Because the intended Live key value was unavailable, Live mode and account could not be confirmed by a non-mutating Stripe API read of that key. Dashboard evidence identifies the Live account and the likely intended restricted key. That is not deployed-secret verification.

## Live webhook inspection

- Destination `Supabase production` is Active at `https://hfnymqjrbppculcofaag.supabase.co/functions/v1/stripe-webhook`.
- API version `2026-08-26.dahlia`.
- Listening to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `checkout.session.expired`, `charge.refunded` and `charge.refund.updated`.
- Event deliveries: none found.
- Signing secret was viewed privately for hashing, then hidden. It was not rolled or overwritten.
- SHA-256 of that current signing secret matched the hosted production `STRIPE_WEBHOOK_SECRET` fingerprint.

## Precise limitation

The hosted production fingerprints are available. The Live webhook signing secret is also available from the existing destination details page, which is why that compare produced Match.

The intended Live `STRIPE_SECRET_KEY` value is not available from the signed-in Dashboard, local env copies, Stripe CLI config, or the private project stores searched in this step. Without that value, SHA-256 cannot be compared with the hosted fingerprint, and a Stripe API read cannot confirm that the hosted secret is the intended Live key.

## Smallest separately approvable configuration action

Privately recover the existing Live restricted key value from the original 15 Dec 2026 secret store, without pasting it into chat, Git or this repository. Then authorize a private SHA-256 compare with the hosted production `STRIPE_SECRET_KEY` fingerprint and a non-mutating Stripe API read confirming Live mode and account `acct_1UFsViKQjGM6fB3K`.

If that original value is no longer recoverable, a later separate approval would be required to create a replacement Live key and set production `STRIPE_SECRET_KEY`. Do not rotate, roll or overwrite either current secret unless a later approval authorizes that replacement.
