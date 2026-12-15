/** Fixed support contact for the guide. The worker reviews and sends the draft. */
export const GUIDE_SUPPORT_EMAIL = 'support@bridgehive.app';

export const GUIDE_SUPPORT_SUBJECT =
  'BridgeHive support — invoice or shift-access issue';

export const GUIDE_SUPPORT_BODY =
  'Invoice reference:\n\nShort description:\n\n';

/**
 * Opening this URL only drafts mail. It does not create a case.
 * Canceling the draft is not a success, so this helper has no sent state.
 */
export type GuideMailOutcome = 'compose' | 'copy-fallback';

export function buildGuideSupportMailto(): string {
  return `mailto:${GUIDE_SUPPORT_EMAIL}?subject=${encodeURIComponent(
    GUIDE_SUPPORT_SUBJECT,
  )}&body=${encodeURIComponent(GUIDE_SUPPORT_BODY)}`;
}

export function guideMailOutcome(canOpen: boolean): GuideMailOutcome {
  return canOpen ? 'compose' : 'copy-fallback';
}

/** True when a draft body accidentally includes sensitive material. */
export function guideMailtoContainsSensitiveMaterial(mailto: string): boolean {
  const decoded = decodeURIComponent(mailto).toLowerCase();
  const blocked = ['password', 'iban', 'tax identification', 'cv ', 'bank account number'];
  return blocked.some((needle) => decoded.includes(needle));
}
