# Isolated App Review demonstration access

**Status:** source prepared locally. Production migration, password reset, Android build, OTA, and store submission are **not** done.

Keep Google Play full-access declaration pending until the deferred SQL is applied, the review password is corrected, and an installed Android build is checked.

## Isolation

- The review worker stays `is_app_review_demo = true`.
- Live `claim_shift`, timesheets, messaging, checkout, payment-sheet, setup-sheet, and account deletion remain blocked for demo workers.
- Demonstration writes go only to `app_review_demo_sessions` and `app_review_demo_messages`.
- Server RPCs authorize from `auth.uid()` and the database demo flag. Client email or flags are not used.

## Apply later

1. Apply `supabase/deferred_migrations/20261222143000_app_review_demo_isolated_access.sql` to the backend the Android review build will use.
2. Reset the password for the confirmed production demo account only, after explicit approval.
3. Ship a new Android build that includes this client.
4. Sign in as the review worker and walk the matrix below on the installed build.

## Feature-access matrix

| Normal worker feature | Review route | Available interaction | Isolation mechanism | Remaining limitation |
| --- | --- | --- | --- | --- |
| Sign in | Worker email/password login | Sign in after password correction | Production demo identity; no worker-app OTP | Declared Play password currently fails; reset not done |
| Home / tabs | Demo shell | Browse sample dashboard | `is_app_review_demo` unlocks shell without verifying the worker | Account remains `draft` |
| Shifts list/detail | Sample upcoming and ended shifts | View details, claim upcoming sample, submit hours on ended sample | Demo RPCs write only demo session state | No live marketplace shifts |
| Work | Sample assignments | View claimed/ended sample work and open sample Messages | Demo catalog assignments only | No live assignments |
| Messages | `/messages` and sample thread | Read and send in the sample conversation | `app_review_demo_messages`; live messaging RPCs still refuse demo workers | Reactions, edits, and deletes stay off |
| Notifications | Profile notifications | Open sample shift, invoice, and message links | Catalog notifications only | No live push required for review |
| Invoices | Unpaid and paid sample invoices | View both; complete demonstration payment on unpaid sample | Demo invoice IDs; live checkout forbidden | No real commission invoice |
| Invoice / receipt PDFs | Invoice documents actions | Download/share labelled demonstration PDFs | On-device demonstration PDF, not live document tables | Not an issued BridgeHive tax document |
| Payment method | Profile payment method | Save a labelled demonstration card | Demo session flag; Stripe setup sheet not called | Not a real saved authorization |
| Live payments | Pay invoice | Demonstration completion only | `complete_app_review_demo_payment`; live checkout/PaymentSheet blocked | No Stripe charge |
| Payout account / credentials | Existing demo-safe screens | View only where already allowed | Existing demo gates | Live payout/credential writes remain restricted |
| Account deletion | Delete account | Blocked | `app_review_demo_forbidden` | Reviewer cannot delete the shared account |

## Revised English review instructions

Open BridgeHive App and choose worker sign-in. Use the dedicated review email and the password supplied after the approved reset. No extra code is required for this account.

This is an App Review demonstration account. A banner stays visible. You can open Messages, review sample shifts, claim the upcoming sample shift, submit hours on the completed sample shift, open unpaid and paid sample invoices, download demonstration invoice and receipt PDFs, save a labelled demonstration payment method, and complete a demonstration invoice payment. These actions use isolated sample data. They do not claim live shifts, open real organisation conversations, save a real card, or create a live charge.

If sign-in fails, the review password has not yet been corrected. Do not treat a successful login alone as full feature access until the installed Android build shows the sample flows above.
