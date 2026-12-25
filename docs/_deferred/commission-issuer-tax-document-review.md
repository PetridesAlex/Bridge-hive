# Commission issuer and Live tax-document review

**Reviewed:** 24 December 2026  
**HEAD at review:** `4eb1875068381129cbe47531c37cdaadc92868ed`  
**Status:** issuer identity already matches the supplied company documents. Owner approved Live non-registration on 24 December 2026. That approval is not independently verified tax eligibility. Production issuance stays blocked.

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

## Source configuration after owner approval

- `COMMISSION_TAX_CONFIGURATION_STATUS` follows Live source `non_registered_approved`
- `vatNumber` remains `null`
- `tinIsVatNumber` remains `false`
- Production document dispatch still returns `production_issuance_blocked_pending_accounting_configuration`
- Production SQL/config remain unapplied
- Commission remains 17% (`1700` bps)
- Invoice due period remains 10 days
- Issued invoices were not reinterpreted

## Later owner-reported update

On 24 December 2026 the owner/user reported that the company currently has no VAT number, has not started trading, has turnover below the general registration threshold, and charges a 17% commission total inclusive of VAT where applicable. Those statements are recorded as owner-reported facts, not independently verified tax eligibility. See `commission-non-registered-accounting.md`.

## Owner approval recorded

On 24 December 2026 the owner explicitly confirmed: “BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.” If VAT becomes applicable later, it is included within the same 17% total. This is an owner-approved Live accounting treatment, not independently verified tax eligibility. See `commission-owner-accounting-approval.md`.

Production SQL/config and Live issuance remain separately gated.
