# Commission issuer and Live tax-document review

**Reviewed:** 24 December 2026  
**HEAD at review:** `4eb1875068381129cbe47531c37cdaadc92868ed`  
**Status:** issuer identity already matches the supplied company documents. Live VAT status and commission tax treatment remain unverified. Production issuance stays blocked.

This note is sanitized. Certificate scans, TAXISnet credentials, officer names, and shareholder details are not stored in Git, public PDFs, app content, or emails. No tax portal was accessed. No government application, production configuration, or deployment was completed.

## Document-confirmed issuer

| Field | Confirmed value | Evidence |
| --- | --- | --- |
| Legal company name | BRIDGEHIVE MEDICAL RECRUITMENT LIMITED | Incorporation certificate |
| Company registration | HE498387 | Incorporation and registered-office certificates |
| Incorporation date | 15 September 2026 | Incorporation certificate |
| Tax Identification Number | 60418646N | TAXISnet email, labelled Α.Φ.Μ. |
| Registered office | Αρχιεπισκόπου Μακαρίου Γ’, 237, DIANA HOUSE, 5ος όροφος, Διαμ./γραφείο 518, 3105 Λεμεσός, Κύπρος | Registered-office certificate |
| Company email in the registry extract | `info@bridgehive.app` | Company/beneficial-ownership registry extract |

The canonical issuer in `packages/domain/src/commission-documents.ts` already records the same legal name, TIN, and registered office. Company registration is stored as `HE 498387`, which is the same number as `HE498387`. No identity code change was required.

`info@bridgehive.app` is the company email recorded in the registry extract and already used for legal/privacy and organization contact. It is not automatically the invoice sender, support address, or worker-email recipient. Support remains `support@bridgehive.app`. The website remains `https://bridgehive.app`.

Incorporation date is a company fact. It is not added to invoice templates.

## What the supplied documents do not establish

- VAT registration or non-registration
- A VAT number or VAT effective date
- Approved VAT treatment or invoice wording for the 17% worker commission
- Whether that 17% includes applicable VAT or whether VAT is added separately

Do not derive a VAT number by adding a country prefix to TIN `60418646N`. TIN is not a VAT number.

The TAXISnet email concerns Income Tax / Defence Contribution new-user registration. It identifies the TIN. It is not a VAT certificate.

The company certificates, beneficial-ownership extract, and memorandum/articles are not VAT-registration approval. The memorandum states that the company will not provide medical activities or services. Do not choose a medical VAT exemption because the company name includes “Medical”. “Exempt Private Company” is corporate-law wording, not a VAT exemption.

Absence of a VAT certificate in this pack is not confirmation that the company is unregistered. It also does not justify `VAT 0%`, `VAT exempt`, or `not VAT registered`.

## Existing configuration kept unchanged

- `COMMISSION_TAX_CONFIGURATION_STATUS` remains `unconfigured`
- `vatNumber` remains `null`
- `tinIsVatNumber` remains `false`
- Production document dispatch still returns `production_issuance_blocked_pending_accounting_configuration`
- Commission remains 17% (`1700` bps)
- Invoice due period remains 10 days
- Issued invoices were not reinterpreted

## Later owner-reported update

On 24 December 2026 the owner/user reported that the company currently has no VAT number, has not started trading, has turnover below the general registration threshold, and charges a 17% commission total inclusive of VAT where applicable. Those statements are recorded as owner-reported facts, not independently verified tax eligibility. The source can now represent an explicitly approved non-registered treatment, but Live configuration remains `unconfigured` until that approval is recorded. See `commission-non-registered-accounting.md`.

## Remaining owner / accountant confirmation

The supplied company documents still do not independently verify VAT eligibility. The owner-reported facts above do not change that. Live accounting remains `unconfigured` until an explicit approval is recorded.

Remaining confirmation before Live issuance:

> For BRIDGEHIVE MEDICAL RECRUITMENT LIMITED, HE498387, TIN 60418646N, explicitly approve the non-registered accounting treatment and the required invoice/receipt wording. Confirm that the company currently has no VAT number, that the 17% commission is the total amount payable, and that no VAT is charged on that commission. This approval is a Live accounting decision. It is not a VAT-registration application.

Do not apply for VAT registration merely to unblock the app.
