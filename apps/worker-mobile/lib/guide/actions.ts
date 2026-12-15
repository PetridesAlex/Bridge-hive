import { GUIDE_ACTION_IDS, type GuideActionId } from '@/lib/guide/topics';

/**
 * Allowlisted guide destinations. Text from a topic is never treated as a URL.
 * None of these call claim, checkout, messaging, or support submission.
 */
export type GuideActionDefinition = {
  id: GuideActionId;
  labelKey: string;
  /** Verified shell route. Null when this action is not a screen. */
  shellHref: string | null;
  /** Account Setup route for an unverified worker. Null when the screen stays closed. */
  setupHref: string | null;
  /** Every concrete path this action is allowed to represent, including aliases. */
  hrefs: readonly string[];
  kind: 'push' | 'mailto';
};

export const GUIDE_ACTIONS: Record<GuideActionId, GuideActionDefinition> = {
  'browse-shifts': {
    id: 'browse-shifts',
    labelKey: 'guide.actions.browseShifts',
    shellHref: '/(tabs)/shifts',
    setupHref: null,
    hrefs: ['/(tabs)/shifts'],
    kind: 'push',
  },
  'open-home': {
    id: 'open-home',
    labelKey: 'guide.actions.openHome',
    shellHref: '/(tabs)',
    setupHref: null,
    hrefs: ['/(tabs)'],
    kind: 'push',
  },
  'open-calendar': {
    id: 'open-calendar',
    labelKey: 'guide.actions.openCalendar',
    shellHref: '/shifts/calendar',
    setupHref: null,
    hrefs: ['/shifts/calendar'],
    kind: 'push',
  },
  'open-my-shifts': {
    id: 'open-my-shifts',
    labelKey: 'guide.actions.openMyShifts',
    shellHref: '/(tabs)/work',
    setupHref: null,
    hrefs: ['/(tabs)/work'],
    kind: 'push',
  },
  'open-earnings': {
    id: 'open-earnings',
    labelKey: 'guide.actions.openEarnings',
    shellHref: '/(tabs)/payments',
    setupHref: null,
    hrefs: ['/(tabs)/payments', '/profile/payments'],
    kind: 'push',
  },
  'open-invoices': {
    id: 'open-invoices',
    labelKey: 'guide.actions.openInvoices',
    shellHref: '/(tabs)/invoices',
    setupHref: null,
    hrefs: ['/(tabs)/invoices', '/profile/invoices'],
    kind: 'push',
  },
  'open-messages': {
    id: 'open-messages',
    labelKey: 'guide.actions.openMessages',
    shellHref: '/messages',
    setupHref: null,
    hrefs: ['/messages'],
    kind: 'push',
  },
  'open-notifications': {
    id: 'open-notifications',
    labelKey: 'guide.actions.openNotifications',
    shellHref: '/profile/notifications',
    setupHref: '/notifications',
    hrefs: ['/profile/notifications', '/notifications'],
    kind: 'push',
  },
  'open-preferences': {
    id: 'open-preferences',
    labelKey: 'guide.actions.openPreferences',
    shellHref: '/profile/notification-preferences',
    setupHref: null,
    hrefs: ['/profile/notification-preferences'],
    kind: 'push',
  },
  'open-documents': {
    id: 'open-documents',
    labelKey: 'guide.actions.openDocuments',
    shellHref: '/profile/documents',
    setupHref: '/documents',
    hrefs: ['/profile/documents', '/documents'],
    kind: 'push',
  },
  'open-payout': {
    id: 'open-payout',
    labelKey: 'guide.actions.openPayout',
    shellHref: '/profile/payout-setup',
    setupHref: '/payout-setup',
    hrefs: ['/profile/payout-setup', '/payout-setup'],
    kind: 'push',
  },
  'open-personal': {
    id: 'open-personal',
    labelKey: 'guide.actions.openPersonal',
    shellHref: '/profile/personal-information',
    setupHref: '/profile/personal-information',
    hrefs: ['/profile/personal-information'],
    kind: 'push',
  },
  'open-pending': {
    id: 'open-pending',
    labelKey: 'guide.actions.openPending',
    shellHref: '/auth/worker/pending',
    setupHref: '/auth/worker/pending',
    hrefs: ['/auth/worker/pending'],
    kind: 'push',
  },
  'open-support': {
    id: 'open-support',
    labelKey: 'guide.actions.openSupport',
    shellHref: '/profile/support',
    setupHref: null,
    hrefs: ['/profile/support'],
    kind: 'push',
  },
  'open-privacy': {
    id: 'open-privacy',
    labelKey: 'guide.actions.openPrivacy',
    shellHref: '/privacy-policy',
    setupHref: '/privacy-policy',
    hrefs: ['/privacy-policy'],
    kind: 'push',
  },
  'open-delete': {
    id: 'open-delete',
    labelKey: 'guide.actions.openDelete',
    shellHref: '/delete-account',
    setupHref: '/delete-account',
    hrefs: ['/delete-account'],
    kind: 'push',
  },
  'open-app-info': {
    id: 'open-app-info',
    labelKey: 'guide.actions.openAppInfo',
    shellHref: '/profile/app-information',
    setupHref: '/profile/app-information',
    hrefs: ['/profile/app-information'],
    kind: 'push',
  },
  'open-profile': {
    id: 'open-profile',
    labelKey: 'guide.actions.openProfile',
    shellHref: '/(tabs)/profile',
    setupHref: null,
    hrefs: ['/(tabs)/profile'],
    kind: 'push',
  },
  'email-support': {
    id: 'email-support',
    labelKey: 'guide.actions.emailSupport',
    shellHref: null,
    setupHref: null,
    hrefs: [],
    kind: 'mailto',
  },
};

export type GuideDestination =
  | { type: 'push'; href: string }
  | { type: 'mailto' }
  | { type: 'blocked' };

export function resolveGuideDestination(
  id: GuideActionId,
  access: { canAccessShell: boolean },
): GuideDestination {
  const action = GUIDE_ACTIONS[id];
  if (action.kind === 'mailto') return { type: 'mailto' };
  const href = access.canAccessShell ? action.shellHref : action.setupHref;
  if (!href) return { type: 'blocked' };
  if (!action.hrefs.includes(href)) return { type: 'blocked' };
  return { type: 'push', href };
}

export function guideActionIdsInUse(): readonly GuideActionId[] {
  return GUIDE_ACTION_IDS;
}
