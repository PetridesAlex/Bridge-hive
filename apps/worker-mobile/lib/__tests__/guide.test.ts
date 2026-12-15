import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_COMMISSION_RATE_BPS,
  WORKER_COMMISSION_DUE_DAYS,
  WORKER_COMMISSION_EXPLAINER,
  isWorkerAccountSetupRouteAllowed,
} from '@bridge-hive/domain';

import { GUIDE_ACTIONS, resolveGuideDestination } from '@/lib/guide/actions';
import {
  billingStatusKind,
  billingStatusMessageKey,
  guideCommissionDueDays,
  guideCommissionExplainer,
  guideCommissionRatePercent,
} from '@/lib/guide/billing-copy';
import {
  GUIDE_NAV_LINKS,
  guideCoverageTopicsAreKnown,
  guideNavHrefIsAllowed,
} from '@/lib/guide/coverage';
import {
  askGuide,
  getGuideSessionSnapshot,
  moveGuideStep,
  openGuideTopic,
  resetGuideSessionForTests,
  restartGuide,
  syncGuideSessionUser,
} from '@/lib/guide/session';
import { matchGuideTopic } from '@/lib/guide/search';
import {
  buildGuideSupportMailto,
  guideMailOutcome,
  guideMailtoContainsSensitiveMaterial,
  GUIDE_SUPPORT_EMAIL,
} from '@/lib/guide/support-mail';
import { GUIDE_SUGGESTIONS, GUIDE_TOPICS, getGuideTopic } from '@/lib/guide/topics';
import { applyAppLanguage, i18n } from '@/i18n';
import { el } from '@/i18n/translations/el';
import { en } from '@/i18n/translations/en';

const root = path.join(__dirname, '../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

function readKey(catalog: object, key: string): unknown {
  return key.split('.').reduce<unknown>((acc, part) => {
    if (acc && typeof acc === 'object' && part in acc) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, catalog);
}

describe('BridgeHive Guide knowledge', () => {
  beforeEach(() => {
    resetGuideSessionForTests();
    applyAppLanguage('en');
  });

  it('covers every concrete navigation href with an allowlisted action', () => {
    expect(guideCoverageTopicsAreKnown()).toBe(true);
    const concrete = GUIDE_NAV_LINKS.filter((link) => link.href);
    expect(concrete.length).toBeGreaterThan(15);
    for (const link of concrete) {
      expect(guideNavHrefIsAllowed(link.href as string)).toBe(true);
    }
    expect(GUIDE_NAV_LINKS.find((link) => link.id === 'tab-my-shifts')?.label).toBe(
      'My shifts',
    );
    expect(GUIDE_NAV_LINKS.find((link) => link.id === 'quick-money')?.topicId).toBe(
      'earnings',
    );
    expect(GUIDE_NAV_LINKS.find((link) => link.id === 'more-earnings')?.topicId).toBe(
      'earnings',
    );
  });

  it('keeps English and Greek topic copy', () => {
    for (const topic of GUIDE_TOPICS) {
      for (const key of [topic.titleKey, topic.introKey, ...topic.stepKeys]) {
        expect(typeof readKey(en, key)).toBe('string');
        expect(typeof readKey(el, key)).toBe('string');
        expect(String(readKey(en, key)).length).toBeGreaterThan(0);
        expect(String(readKey(el, key)).length).toBeGreaterThan(0);
      }
    }
    for (const chip of GUIDE_SUGGESTIONS) {
      expect(typeof readKey(en, chip.labelKey)).toBe('string');
      expect(typeof readKey(el, chip.labelKey)).toBe('string');
    }
  });

  it('matches the suggested questions, Greek payments, and a fallback', () => {
    expect(matchGuideTopic('Accept my first shift')).toBe('accepting-shifts');
    expect(matchGuideTopic('Explain the app menu')).toBe('navigation');
    expect(matchGuideTopic('How do payments work?')).toBe('payments');
    expect(matchGuideTopic("Why can't I accept shifts?")).toBe('overdue-access');
    expect(matchGuideTopic('Contact support')).toBe('support');
    expect(matchGuideTopic('Πώς λειτουργούν οι πληρωμές;')).toBe('payments');
    expect(matchGuideTopic('what is the weather today')).toBeNull();
  });

  it('walks multi-step topics and restarts without claiming', () => {
    syncGuideSessionUser('worker-a');
    openGuideTopic('accepting-shifts', 'Accept my first shift');
    const opened = getGuideSessionSnapshot().messages;
    const topicMessage = opened.find((message) => message.kind === 'topic');
    expect(topicMessage && topicMessage.kind === 'topic' && topicMessage.stepIndex).toBe(0);
    if (!topicMessage || topicMessage.kind !== 'topic') return;
    moveGuideStep(topicMessage.id, 1);
    moveGuideStep(topicMessage.id, 1);
    const stepped = getGuideSessionSnapshot().messages.find((message) => message.id === topicMessage.id);
    expect(stepped && stepped.kind === 'topic' && stepped.stepIndex).toBe(2);
    moveGuideStep(topicMessage.id, -10);
    const floored = getGuideSessionSnapshot().messages.find((message) => message.id === topicMessage.id);
    expect(floored && floored.kind === 'topic' && floored.stepIndex).toBe(0);
    const last = getGuideTopic('accepting-shifts').stepKeys.length - 1;
    moveGuideStep(topicMessage.id, 50);
    const capped = getGuideSessionSnapshot().messages.find((message) => message.id === topicMessage.id);
    expect(capped && capped.kind === 'topic' && capped.stepIndex).toBe(last);
    restartGuide();
    expect(getGuideSessionSnapshot().messages.map((message) => message.kind)).toEqual(['greeting']);
  });

  it('returns the fixed fallback for an unknown question', () => {
    syncGuideSessionUser('worker-a');
    expect(askGuide('tell me a joke about boats')).toBe('fallback');
    expect(getGuideSessionSnapshot().messages.some((message) => message.kind === 'fallback')).toBe(
      true,
    );
    expect(askGuide('   ')).toBe('ignored');
  });

  it('clears the transcript when the signed-in worker changes', () => {
    syncGuideSessionUser('worker-a');
    askGuide('How do payments work?');
    expect(getGuideSessionSnapshot().messages.length).toBeGreaterThan(1);
    syncGuideSessionUser('worker-b');
    expect(getGuideSessionSnapshot().userId).toBe('worker-b');
    expect(getGuideSessionSnapshot().messages.map((message) => message.kind)).toEqual(['greeting']);
    syncGuideSessionUser(null);
    expect(getGuideSessionSnapshot().userId).toBeNull();
    expect(getGuideSessionSnapshot().messages.map((message) => message.kind)).toEqual(['greeting']);
  });

  it('uses the domain commission rate, deadline, and explainer', () => {
    expect(guideCommissionRatePercent()).toBe(DEFAULT_COMMISSION_RATE_BPS / 100);
    expect(guideCommissionRatePercent()).toBe(17);
    expect(guideCommissionDueDays()).toBe(WORKER_COMMISSION_DUE_DAYS);
    expect(guideCommissionDueDays()).toBe(10);
    expect(guideCommissionExplainer()).toBe(WORKER_COMMISSION_EXPLAINER);
    applyAppLanguage('en');
    const general = i18n.t('guide.billingGeneral', {
      rate: guideCommissionRatePercent(),
      days: guideCommissionDueDays(),
    });
    expect(general).toContain('support@bridgehive.app');
    expect(
      i18n.t('guide.topics.payments.s0', {
        rate: guideCommissionRatePercent(),
        days: guideCommissionDueDays(),
      }),
    ).toContain('17%');
    expect(general).not.toContain('%{rate}');
    const deadline = i18n.t('guide.billingDeadline', {
      rate: guideCommissionRatePercent(),
      days: guideCommissionDueDays(),
    });
    expect(deadline).toContain('10');
    applyAppLanguage('el');
    const greek = i18n.t('guide.billingGeneral', {
      rate: guideCommissionRatePercent(),
      days: guideCommissionDueDays(),
    });
    expect(greek).toContain('support@bridgehive.app');
    expect(
      i18n.t('guide.topics.payments.s0', {
        rate: guideCommissionRatePercent(),
        days: guideCommissionDueDays(),
      }),
    ).toContain('17%');
    applyAppLanguage('en');
  });

  it('selects restricted, clear, unknown, and signed-out billing copy', () => {
    expect(
      billingStatusKind({ signedIn: true, summary: { standing: 'restricted' } }),
    ).toBe('restricted');
    expect(
      billingStatusKind({ signedIn: true, summary: { standing: 'good_standing' } }),
    ).toBe('clear');
    expect(billingStatusKind({ signedIn: true, error: 'denied', summary: null })).toBe(
      'unavailable',
    );
    expect(billingStatusKind({ signedIn: true, summary: { standing: 'mystery' } })).toBe(
      'unavailable',
    );
    expect(
      billingStatusKind({
        signedIn: false,
        summary: { standing: 'restricted' },
      }),
    ).toBe('signed-out');
    expect(billingStatusMessageKey('unavailable')).toBe('guide.billingUnavailable');
    expect(i18n.t('guide.billingUnavailable')).toBe('Billing status unavailable');
    expect(i18n.t('guide.billingRestricted')).toContain('accepting new shifts');
    expect(i18n.t('guide.billingRestricted')).not.toContain('account is locked');
  });

  it('builds an encoded support draft and treats cancel as not sent', () => {
    const mailto = buildGuideSupportMailto();
    expect(mailto.startsWith(`mailto:${GUIDE_SUPPORT_EMAIL}?`)).toBe(true);
    expect(mailto).toContain(encodeURIComponent('BridgeHive support — invoice or shift-access issue'));
    expect(mailto).toContain(encodeURIComponent('Invoice reference:'));
    expect(guideMailtoContainsSensitiveMaterial(mailto)).toBe(false);
    expect(decodeURIComponent(mailto).toLowerCase()).not.toContain('password');
    expect(guideMailOutcome(true)).toBe('compose');
    expect(guideMailOutcome(false)).toBe('copy-fallback');
    expect(guideMailOutcome(false)).not.toBe('sent');
  });

  it('blocks marketplace routes for onboarding and never pushes a mail address as a route', () => {
    expect(resolveGuideDestination('browse-shifts', { canAccessShell: false })).toEqual({
      type: 'blocked',
    });
    expect(resolveGuideDestination('browse-shifts', { canAccessShell: true })).toEqual({
      type: 'push',
      href: '/(tabs)/shifts',
    });
    expect(resolveGuideDestination('open-documents', { canAccessShell: false })).toEqual({
      type: 'push',
      href: '/documents',
    });
    expect(resolveGuideDestination('email-support', { canAccessShell: false })).toEqual({
      type: 'mailto',
    });
    expect(resolveGuideDestination('open-invoices', { canAccessShell: true }).type).toBe('push');
    for (const action of Object.values(GUIDE_ACTIONS)) {
      expect(action.kind === 'mailto' || action.hrefs.every((href) => href.startsWith('/'))).toBe(
        true,
      );
    }
  });

  it('is wired into Home, More, Support, Account Setup, and the unverified allowlist', () => {
    expect(source('app/(tabs)/index.tsx')).toContain('<GuideHomeEntry />');
    expect(source('components/guide/GuideHomeEntry.tsx')).toContain("router.push('/guide')");
    expect(source('app/(tabs)/profile/index.tsx')).toContain("router.push('/guide')");
    expect(source('app/(tabs)/profile/support.tsx')).toContain("router.push('/guide')");
    expect(source('app/auth/worker/pending.tsx')).toContain("router.push('/guide')");
    expect(source('app/_layout.tsx')).toContain('name="guide"');
    expect(isWorkerAccountSetupRouteAllowed('/guide')).toBe(true);
    const screen = source('components/guide/GuideScreen.tsx');
    expect(screen).toContain('showBack');
    expect(screen).toContain('backFallback="/(tabs)"');
    expect(screen).not.toContain('BackHandler');
    expect(screen).not.toContain('claimShift');
    expect(screen).not.toContain('startWorkerInvoiceCheckout');
  });

  it('does not import claim, checkout, or messaging from the guide modules', () => {
    const files = [
      'lib/guide/topics.ts',
      'lib/guide/search.ts',
      'lib/guide/actions.ts',
      'lib/guide/coverage.ts',
      'lib/guide/billing-copy.ts',
      'lib/guide/support-mail.ts',
      'lib/guide/session.ts',
    ];
    const combined = files.map((file) => source(file)).join('\n');
    expect(combined).not.toContain('claimShift');
    expect(combined).not.toContain('startWorkerInvoiceCheckout');
    expect(combined).not.toContain('getOrCreateConversation');
    expect(combined).not.toContain('supabase');
  });
});
