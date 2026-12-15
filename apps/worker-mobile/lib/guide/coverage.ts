import { GUIDE_ACTIONS } from '@/lib/guide/actions';
import { GUIDE_TOPIC_IDS, type GuideTopicId } from '@/lib/guide/topics';

/**
 * Visible navigation links and the topic that explains them.
 * Labels are the English strings workers see. Routes are the real destinations.
 */
export type GuideNavLink = {
  id: string;
  label: string;
  /** Null when the control is not a route (language chooser, sign-out, menu button). */
  href: string | null;
  topicId: GuideTopicId;
  where: string;
};

export const GUIDE_NAV_LINKS: readonly GuideNavLink[] = [
  { id: 'tab-home', label: 'Home', href: '/(tabs)', topicId: 'home', where: 'Bottom bar' },
  { id: 'tab-shifts', label: 'Shifts', href: '/(tabs)/shifts', topicId: 'shifts', where: 'Bottom bar' },
  {
    id: 'tab-my-shifts',
    label: 'My shifts',
    href: '/(tabs)/work',
    topicId: 'my-shifts',
    where: 'Bottom bar and center brand button',
  },
  {
    id: 'tab-earnings',
    label: 'Earnings',
    href: '/(tabs)/payments',
    topicId: 'earnings',
    where: 'Bottom bar',
  },
  {
    id: 'tab-invoices',
    label: 'Invoices',
    href: '/(tabs)/invoices',
    topicId: 'invoices',
    where: 'Bottom bar',
  },
  { id: 'tab-more', label: 'More', href: '/(tabs)/profile', topicId: 'navigation', where: 'Bottom bar' },
  {
    id: 'header-messages',
    label: 'Messages',
    href: '/messages',
    topicId: 'messages',
    where: 'Home header',
  },
  {
    id: 'header-notifications',
    label: 'Notifications',
    href: '/profile/notifications',
    topicId: 'notifications',
    where: 'Home header',
  },
  {
    id: 'header-menu',
    label: 'Open navigation menu',
    href: null,
    topicId: 'navigation',
    where: 'Home header',
  },
  {
    id: 'home-next-shift',
    label: 'Next shift',
    href: null,
    topicId: 'home',
    where: 'Home',
  },
  {
    id: 'shift-detail',
    label: 'Shift details',
    href: null,
    topicId: 'accepting-shifts',
    where: 'Home, calendar, and Shifts',
  },
  {
    id: 'quick-open-shifts',
    label: 'Open shifts',
    href: '/(tabs)/shifts',
    topicId: 'shifts',
    where: 'Home shortcuts',
  },
  {
    id: 'quick-my-shifts',
    label: 'My shifts',
    href: '/(tabs)/work',
    topicId: 'my-shifts',
    where: 'Home shortcuts',
  },
  {
    id: 'quick-money',
    label: 'Money',
    href: '/(tabs)/payments',
    topicId: 'earnings',
    where: 'Home shortcuts',
  },
  {
    id: 'drawer-calendar',
    label: 'Calendar',
    href: '/shifts/calendar',
    topicId: 'calendar',
    where: 'Navigation menu',
  },
  {
    id: 'drawer-money',
    label: 'Money',
    href: '/(tabs)/payments',
    topicId: 'earnings',
    where: 'Navigation menu',
  },
  {
    id: 'drawer-invoices',
    label: 'Invoices',
    href: '/(tabs)/invoices',
    topicId: 'invoices',
    where: 'Navigation menu',
  },
  {
    id: 'drawer-payout',
    label: 'Payout setup',
    href: '/profile/payout-setup',
    topicId: 'payout',
    where: 'Navigation menu',
  },
  {
    id: 'drawer-documents',
    label: 'Credentials',
    href: '/profile/documents',
    topicId: 'credentials',
    where: 'Navigation menu',
  },
  {
    id: 'more-personal',
    label: 'Personal information',
    href: '/profile/personal-information',
    topicId: 'profile',
    where: 'More',
  },
  {
    id: 'more-setup',
    label: 'Account Setup',
    href: '/auth/worker/pending',
    topicId: 'onboarding',
    where: 'More, while unverified',
  },
  {
    id: 'more-credentials',
    label: 'Credentials',
    href: '/profile/documents',
    topicId: 'credentials',
    where: 'More',
  },
  {
    id: 'more-payout',
    label: 'Payout account',
    href: '/profile/payout-setup',
    topicId: 'payout',
    where: 'More',
  },
  {
    id: 'more-notifications',
    label: 'Notifications',
    href: '/profile/notifications',
    topicId: 'notifications',
    where: 'More',
  },
  {
    id: 'more-messages',
    label: 'Messages',
    href: '/messages',
    topicId: 'messages',
    where: 'More',
  },
  {
    id: 'more-prefs',
    label: 'Notification preferences',
    href: '/profile/notification-preferences',
    topicId: 'notifications',
    where: 'More',
  },
  {
    id: 'more-earnings',
    label: 'Earnings',
    href: '/profile/payments',
    topicId: 'earnings',
    where: 'More',
  },
  {
    id: 'more-invoices',
    label: 'Invoices',
    href: '/profile/invoices',
    topicId: 'invoices',
    where: 'More',
  },
  {
    id: 'more-support',
    label: 'Support',
    href: '/profile/support',
    topicId: 'support',
    where: 'More',
  },
  {
    id: 'more-privacy',
    label: 'Privacy Policy',
    href: '/privacy-policy',
    topicId: 'privacy',
    where: 'More and Support',
  },
  {
    id: 'more-delete',
    label: 'Delete account',
    href: '/delete-account',
    topicId: 'deletion',
    where: 'More',
  },
  {
    id: 'more-language',
    label: 'Language',
    href: null,
    topicId: 'language',
    where: 'More and navigation menu',
  },
  {
    id: 'more-app-info',
    label: 'App information',
    href: '/profile/app-information',
    topicId: 'app-information',
    where: 'More',
  },
  {
    id: 'more-sign-out',
    label: 'Sign out',
    href: null,
    topicId: 'sign-out',
    where: 'More',
  },
  {
    id: 'setup-documents',
    label: 'Credentials',
    href: '/documents',
    topicId: 'credentials',
    where: 'Account Setup',
  },
  {
    id: 'setup-payout',
    label: 'Payout account',
    href: '/payout-setup',
    topicId: 'payout',
    where: 'Account Setup',
  },
  {
    id: 'setup-notifications',
    label: 'Notifications',
    href: '/notifications',
    topicId: 'notifications',
    where: 'Account Setup',
  },
  {
    id: 'setup-delete',
    label: 'Delete account',
    href: '/delete-account',
    topicId: 'deletion',
    where: 'Account Setup',
  },
  {
    id: 'setup-support-mail',
    label: 'support@bridgehive.app',
    href: null,
    topicId: 'support',
    where: 'Account Setup',
  },
  {
    id: 'claim-shift',
    label: 'Claim shift',
    href: null,
    topicId: 'accepting-shifts',
    where: 'Shift details',
  },
  {
    id: 'submit-hours',
    label: 'Submit completed hours',
    href: null,
    topicId: 'completing-shifts',
    where: 'Shift details and My shifts',
  },
];

const ALLOWED_HREFS = new Set(
  Object.values(GUIDE_ACTIONS).flatMap((action) => action.hrefs),
);

export function guideNavHrefIsAllowed(href: string): boolean {
  return ALLOWED_HREFS.has(href);
}

export function guideCoverageTopicsAreKnown(): boolean {
  const known = new Set<string>(GUIDE_TOPIC_IDS);
  return GUIDE_NAV_LINKS.every((link) => known.has(link.topicId));
}
