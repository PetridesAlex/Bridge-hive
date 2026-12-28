/**
 * Live commission accounting treatment.
 * Empty VAT fields never imply non-registration. The 24 Dec 2026 owner
 * approval records explicit non-registration. This is not independently
 * verified tax eligibility.
 */

import { formatMoneyMinor } from './money';

export type CommissionAccountingLocale = 'en' | 'el';

function formatAccountingMoney(
  amountMinor: number,
  currency: string,
  locale: CommissionAccountingLocale,
): string {
  return formatMoneyMinor(amountMinor, currency, locale === 'el' ? 'el-CY' : 'en-CY');
}

export const COMMISSION_ACCOUNTING_STATUSES = [
  'unconfigured',
  'non_registered_approved',
  'registration_pending',
  'registered_approved',
] as const;

export type CommissionAccountingStatus = (typeof COMMISSION_ACCOUNTING_STATUSES)[number];

export type CommissionAccountingConfig = {
  status: CommissionAccountingStatus;
  vatNumber: string | null;
  vatRateBps: number | null;
  vatEffectiveDate: string | null;
};

/**
 * Owner-approved Live accounting configuration, 24 December 2026.
 * Not independently verified tax eligibility. No VAT number or effective date.
 */
export const COMMISSION_LIVE_ACCOUNTING_CONFIG: CommissionAccountingConfig = {
  status: 'non_registered_approved',
  vatNumber: null,
  vatRateBps: null,
  vatEffectiveDate: null,
};

export const COMMISSION_OWNER_APPROVED_ACCOUNTING = {
  approvedOn: '2026-12-24',
  recordedAs: 'owner_approved_not_independently_verified',
  wordingEn:
    'BridgeHive is not VAT registered. No VAT is charged on this commission. The 17% commission is the total amount payable.',
  wordingEl:
    'Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ. Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια. Η προμήθεια 17% είναι το συνολικό πληρωτέο ποσό.',
  vatIncludedInSameTotalIfLaterApplicable: true,
} as const;

export const COMMISSION_OWNER_REPORTED_ACCOUNTING_FACTS = {
  recordedAs: 'owner_reported_not_independently_verified',
  noVatNumber: true,
  hasNotStartedTrading: true,
  turnoverBelowGeneralRegistrationThreshold: true,
  commissionIncludesVatWhereApplicable: true,
  vatAppliedFor: false,
} as const;

export function isCommissionAccountingStatus(
  value: string | null | undefined,
): value is CommissionAccountingStatus {
  return COMMISSION_ACCOUNTING_STATUSES.includes(value as CommissionAccountingStatus);
}

export function normalizeCommissionAccountingStatus(
  value: string | null | undefined,
): CommissionAccountingStatus | 'test_synthetic_fixture' | 'approved' | string {
  const status = (value ?? '').trim();
  return status || 'unconfigured';
}

export function splitVatInclusiveTotal(
  totalMinor: number,
  vatRateBps: number,
): { netMinor: number; vatMinor: number; totalMinor: number } {
  if (!Number.isInteger(totalMinor) || totalMinor < 0) {
    throw new Error('totalMinor must be a non-negative integer');
  }
  if (!Number.isInteger(vatRateBps) || vatRateBps <= 0 || vatRateBps > 10000) {
    throw new Error('vatRateBps out of range');
  }
  const vatMinor = Math.round((totalMinor * vatRateBps) / (10000 + vatRateBps));
  return {
    netMinor: totalMinor - vatMinor,
    vatMinor,
    totalMinor,
  };
}

export function commissionAccountingReadiness(
  config: CommissionAccountingConfig = COMMISSION_LIVE_ACCOUNTING_CONFIG,
): { ready: boolean; blockers: string[] } {
  const blockers: string[] = [];
  if (config.status === 'unconfigured') {
    blockers.push('live_tax_treatment_unconfigured');
  } else if (config.status === 'registration_pending') {
    blockers.push('live_tax_registration_pending');
  } else if (config.status === 'non_registered_approved') {
    if (config.vatNumber) blockers.push('non_registered_vat_number_must_be_empty');
    if (config.vatRateBps != null) blockers.push('non_registered_vat_rate_must_be_empty');
    if (config.vatEffectiveDate != null) {
      blockers.push('non_registered_vat_effective_date_must_be_empty');
    }
  } else if (config.status === 'registered_approved') {
    if (!config.vatNumber?.trim()) blockers.push('missing_approved_vat_number');
    if (config.vatRateBps == null || config.vatRateBps <= 0) {
      blockers.push('missing_approved_vat_rate');
    }
    if (!config.vatEffectiveDate?.trim()) blockers.push('missing_vat_effective_date');
  } else {
    blockers.push('live_tax_treatment_unconfigured');
  }
  return { ready: blockers.length === 0, blockers };
}

export function commissionAccountingIssuedDate(issuedAt: string): string {
  const date = new Date(issuedAt);
  if (Number.isNaN(date.getTime())) return issuedAt.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Nicosia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function freezeCommissionAccountingSnapshot(input: {
  config?: CommissionAccountingConfig;
  issuedAt: string;
  commissionAmountMinor: number;
}): {
  taxConfigurationStatus: CommissionAccountingStatus;
  issuerVatNumber: string | null;
  taxRateBps: number | null;
  taxEffectiveDate: string | null;
  commissionNetMinor: number;
  commissionVatMinor: number;
  taxLines: Array<{ label: string; amountMinor: number }>;
} {
  const config = input.config ?? COMMISSION_LIVE_ACCOUNTING_CONFIG;
  const issuedDate = commissionAccountingIssuedDate(input.issuedAt);
  const ready = commissionAccountingReadiness(config).ready;
  const registeredEffective =
    ready &&
    config.status === 'registered_approved' &&
    Boolean(config.vatEffectiveDate) &&
    issuedDate >= String(config.vatEffectiveDate);

  if (ready && config.status === 'non_registered_approved') {
    return {
      taxConfigurationStatus: 'non_registered_approved',
      issuerVatNumber: null,
      taxRateBps: null,
      taxEffectiveDate: null,
      commissionNetMinor: input.commissionAmountMinor,
      commissionVatMinor: 0,
      taxLines: [],
    };
  }

  if (registeredEffective && config.vatNumber && config.vatRateBps) {
    const split = splitVatInclusiveTotal(input.commissionAmountMinor, config.vatRateBps);
    return {
      taxConfigurationStatus: 'registered_approved',
      issuerVatNumber: config.vatNumber,
      taxRateBps: config.vatRateBps,
      taxEffectiveDate: config.vatEffectiveDate,
      commissionNetMinor: split.netMinor,
      commissionVatMinor: split.vatMinor,
      taxLines: [
        { label: 'Net commission', amountMinor: split.netMinor },
        { label: `VAT ${formatVatRateLabel(config.vatRateBps)}`, amountMinor: split.vatMinor },
      ],
    };
  }

  return {
    taxConfigurationStatus:
      config.status === 'registration_pending' ? 'registration_pending' : 'unconfigured',
    issuerVatNumber: null,
    taxRateBps: null,
    taxEffectiveDate: null,
    commissionNetMinor: input.commissionAmountMinor,
    commissionVatMinor: 0,
    taxLines: [],
  };
}

export function formatVatRateLabel(vatRateBps: number): string {
  const pct = vatRateBps / 100;
  return `${pct.toFixed(vatRateBps % 100 === 0 ? 0 : 2)}%`;
}

export function commissionIssuerVatLine(input: {
  taxConfigurationStatus: string;
  vatNumber: string | null | undefined;
  locale?: CommissionAccountingLocale;
}): string {
  const locale = input.locale ?? 'en';
  const status = normalizeCommissionAccountingStatus(input.taxConfigurationStatus);
  if (status === 'registered_approved' && input.vatNumber?.trim()) {
    return locale === 'el'
      ? `Αριθμός ΦΠΑ: ${input.vatNumber.trim()}`
      : `VAT number: ${input.vatNumber.trim()}`;
  }
  if (status === 'non_registered_approved') {
    return locale === 'el'
      ? 'Αριθμός ΦΠΑ: κανένας — η εταιρεία δεν είναι εγγεγραμμένη στο ΦΠΑ'
      : 'VAT number: none — company is not VAT registered';
  }
  return locale === 'el' ? 'Αριθμός ΦΠΑ: δεν έχει καταγραφεί' : 'VAT number: not recorded';
}

export function commissionAccountingNotice(input: {
  taxConfigurationStatus: string;
  taxLines: Array<{ label: string; amountMinor: number }>;
  currency: string;
  locale: CommissionAccountingLocale;
  vatRateBps?: number | null;
  commissionAmountMinor?: number | null;
  commissionNetMinor?: number | null;
  commissionVatMinor?: number | null;
}): string[] {
  const status = normalizeCommissionAccountingStatus(input.taxConfigurationStatus);
  const locale = input.locale;

  if (status === 'non_registered_approved') {
    return locale === 'el'
      ? [
          'Η BridgeHive δεν είναι εγγεγραμμένη στο ΦΠΑ.',
          'Δεν χρεώνεται ΦΠΑ σε αυτή την προμήθεια.',
          'Η προμήθεια 17% είναι το συνολικό πληρωτέο ποσό.',
        ]
      : [
          'BridgeHive is not VAT registered.',
          'No VAT is charged on this commission.',
          'The 17% commission is the total amount payable.',
        ];
  }

  if (status === 'registered_approved') {
    const total = input.commissionAmountMinor ?? null;
    const net = input.commissionNetMinor ?? null;
    const vat = input.commissionVatMinor ?? null;
    const rate = input.vatRateBps ?? null;
    if (total != null && net != null && vat != null && rate != null && net + vat === total) {
      return locale === 'el'
        ? [
            `Καθαρή προμήθεια ${formatAccountingMoney(net, input.currency, locale)}`,
            `ΦΠΑ ${formatVatRateLabel(rate)} ${formatAccountingMoney(vat, input.currency, locale)}`,
            `Σύνολο με ΦΠΑ ${formatAccountingMoney(total, input.currency, locale)}`,
            'Η προμήθεια 17% περιλαμβάνει τον εγκεκριμένο ΦΠΑ.',
          ]
        : [
            `Net commission ${formatAccountingMoney(net, input.currency, locale)}`,
            `VAT ${formatVatRateLabel(rate)} ${formatAccountingMoney(vat, input.currency, locale)}`,
            `Total including VAT ${formatAccountingMoney(total, input.currency, locale)}`,
            'The 17% commission includes the approved VAT.',
          ];
    }
    if (input.taxLines.length > 0) {
      return input.taxLines.map(
        (line) => `${line.label} ${formatAccountingMoney(line.amountMinor, input.currency, locale)}`,
      );
    }
  }

  if (status === 'registration_pending') {
    return locale === 'el'
      ? ['Η εγγραφή ΦΠΑ εκκρεμεί. Η λογιστική μεταχείριση Live δεν έχει εγκριθεί.']
      : ['VAT registration is pending. Live accounting treatment is not approved.'];
  }

  return locale === 'el'
    ? ['Η λογιστική μεταχείριση Live δεν έχει ρυθμιστεί. Ο ΑΦΤ δεν είναι αριθμός ΦΠΑ.']
    : ['Live accounting treatment is not configured. TIN is not a VAT number.'];
}

export function commissionAccountingIsReadyStatus(status: string | null | undefined): boolean {
  return status === 'non_registered_approved' || status === 'registered_approved';
}
