# Production Stripe secret verification

**Date:** 24 December 2026  
**Project:** Bridge-Hive production `hfnymqjrbppculcofaag`  
**Mode:** read-only  
**Values printed:** none  
**Local env copies used:** no

## Results

| Check | Result | Method |
| --- | --- | --- |
| Production `STRIPE_SECRET_KEY` is the intended Live key | Unverified | Hosted Edge secret listing shows the name is present. The stored value cannot be read back. Stripe Dashboard does not re-display the full secret key. Local env copies were not used. |
| Production `STRIPE_WEBHOOK_SECRET` matches the existing Live webhook destination secret | Unverified | Hosted Edge secret listing shows the name is present. The stored value cannot be read back. The Live destination signing secret was not revealed. Local env copies were not used. |

## What was inspected

- Production Edge Function Secrets dashboard for project `hfnymqjrbppculcofaag`: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are present by name. Stored values were not shown, copied, rotated, or overwritten.
- Signed-in Live Stripe Dashboard workbench, account `acct_1UFsViKQjGM6fB3K`: destination `Supabase production` is Active at `https://hfnymqjrbppculcofaag.supabase.co/functions/v1/stripe-webhook`. Signing secret was not revealed or rolled. No payment was created.
- Cursor IDE Stripe Dashboard tab could not load the Dashboard.
- No hosted verification was claimed from `apps/web/.env.local` or any other local env copy.

## Precise limitation

Supabase Edge secrets cannot be read back after they are set. Stripe does not re-display a stored Live secret key, and matching a webhook signing secret requires comparing two values that this task is not allowed to expose. Without those hosted values, a boolean match cannot be produced.

## Smallest separately approvable configuration step

An owner or admin privately confirms, without pasting values into chat, Git, or this repository:

1. Production Edge `STRIPE_SECRET_KEY` is the intended Live key for Bridge-Hive App.
2. Production Edge `STRIPE_WEBHOOK_SECRET` equals the Live webhook destination signing secret for `https://hfnymqjrbppculcofaag.supabase.co/functions/v1/stripe-webhook`.

Do not rotate or overwrite either secret unless that private compare fails and a later approval authorizes a replacement.
