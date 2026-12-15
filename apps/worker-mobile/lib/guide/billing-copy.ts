import {
  DEFAULT_COMMISSION_RATE_BPS,
  WORKER_COMMISSION_DUE_DAYS,
  WORKER_COMMISSION_EXPLAINER,
} from '@bridge-hive/domain';

export type GuideBillingKind = 'restricted' | 'clear' | 'unavailable' | 'signed-out';

/** Percent shown in guide copy. 1700 bps -> 17. */
export function guideCommissionRatePercent(): number {
  return DEFAULT_COMMISSION_RATE_BPS / 100;
}

export function guideCommissionDueDays(): number {
  return WORKER_COMMISSION_DUE_DAYS;
}

/** Canonical sentence. Do not rephrase this into a second policy. */
export function guideCommissionExplainer(): string {
  return WORKER_COMMISSION_EXPLAINER;
}

export function guideCommissionInterpolation(): { rate: number; days: number } {
  return {
    rate: guideCommissionRatePercent(),
    days: guideCommissionDueDays(),
  };
}

/**
 * Choose the account-status paragraph.
 * Signed-out never reads a summary. Unknown or failed standing is unavailable,
 * not a guessed balance or a clear account.
 */
export function billingStatusKind(input: {
  signedIn: boolean;
  error?: string | null;
  summary?: { standing?: string | null } | null;
}): GuideBillingKind {
  if (!input.signedIn) return 'signed-out';
  if (input.error || !input.summary) return 'unavailable';
  if (input.summary.standing === 'restricted') return 'restricted';
  if (input.summary.standing === 'good_standing') return 'clear';
  return 'unavailable';
}

const STATUS_KEYS: Record<GuideBillingKind, string> = {
  restricted: 'guide.billingRestricted',
  clear: 'guide.billingClear',
  unavailable: 'guide.billingUnavailable',
  'signed-out': 'guide.billingSignedOut',
};

export function billingStatusMessageKey(kind: GuideBillingKind): string {
  return STATUS_KEYS[kind];
}
