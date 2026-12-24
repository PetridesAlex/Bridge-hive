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

## Remaining owner / accountant confirmation

Ask the authorized owner or accountant to obtain the current VAT registration status from the company’s Tax For All account or Tax Department records. A VAT-registration certificate or a redacted status screenshot is useful. The TAXISnet access email is not a substitute.

Required confirmation:

> For BRIDGEHIVE MEDICAL RECRUITMENT LIMITED, HE498387, TIN 60418646N, please confirm current VAT registration/non-registration and any relevant effective date. If registered, provide the actual VAT number. Please approve the VAT treatment and required wording for the platform commission charged to workers. Also confirm whether our 17% commission includes applicable VAT or whether VAT is added separately.

Do not apply for VAT registration merely to unblock the app. First establish the actual status and obligations.

Accounting fields still awaiting approval:

- Current VAT registration or documented non-registration, and any effective date
- Actual VAT number, only if registered
- Approved VAT treatment and required invoice wording for the worker commission
- Whether the 17% commission includes applicable VAT or VAT is added separately

Until those fields are approved, Live accounting stays `unconfigured` and production document/email issuance stays blocked.
