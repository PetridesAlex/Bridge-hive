'use client';

import { ArrowRight, Clock, ShieldCheck, Stethoscope, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';

import type { MarketingDictionary } from '@/lib/marketing-i18n/dictionaries';
import {
  localizePath,
  stripLocalePrefix,
  type MarketingLocale,
} from '@/lib/marketing-i18n';

/** Seconds of active (tab visible) time on the site before the promo appears. */
export const RECRUITMENT_PROMO_DELAY_SECONDS = 8;

const TICK_MS = 500;
const LEAVE_MS = 260;

type RecruitmentPromoProps = {
  promo: MarketingDictionary['recruitmentPromo'];
  locale: MarketingLocale;
};

/**
 * Friendly announcement that advertises the talent network once a visitor has
 * been active on the public site for a short while. Non-modal (never steals
 * focus), waits for the logo intro and storage notice, and stays out of the way
 * on the recruitment pages themselves. Dismissal lasts for this document only.
 */
export function RecruitmentPromo({ promo, locale }: RecruitmentPromoProps) {
  const pathname = usePathname() ?? '/';
  const titleId = useId();

  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const onRecruitmentPage =
    stripLocalePrefix(pathname).startsWith('/recruitment');

  // Count active time and reveal once eligible.
  useEffect(() => {
    if (visible || onRecruitmentPage || dismissed) return;

    let activeMs = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      activeMs += TICK_MS;
      if (activeMs < RECRUITMENT_PROMO_DELAY_SECONDS * 1000) return;

      const introDone =
        document.documentElement.getAttribute('data-m-intro') === 'done' ||
        !document.querySelector('.m-intro');
      const storageNoticeOpen = !!document.querySelector('.m-storage-notice');
      if (!introDone || storageNoticeOpen) return;

      window.clearInterval(id);
      setVisible(true);
    }, TICK_MS);

    return () => window.clearInterval(id);
  }, [visible, onRecruitmentPage, dismissed]);

  function close() {
    setDismissed(true);
    setLeaving(true);
    window.setTimeout(() => {
      setVisible(false);
      setLeaving(false);
    }, LEAVE_MS);
  }

  if (!visible || onRecruitmentPage) return null;

  const applyHref = localizePath('/recruitment/apply', locale);
  const learnHref = localizePath('/recruitment', locale);

  return (
    <aside
      className={`m-promo${leaving ? ' is-leaving' : ''}`}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        className="m-promo-close"
        onClick={() => close()}
        aria-label={promo.close}
      >
        <X size={16} aria-hidden />
      </button>

      <div className="m-promo-banner">
        <span className="m-promo-badge">
          <span className="m-promo-pulse" aria-hidden />
          {promo.badge}
        </span>
        <span className="m-promo-icon" aria-hidden>
          <Stethoscope size={22} />
        </span>
      </div>

      <div className="m-promo-body">
        <ul className="m-promo-roles" aria-label={promo.roles}>
          {promo.roles
            .split('·')
            .map((role) => role.trim())
            .filter(Boolean)
            .map((role, index) => (
              <li
                key={role}
                className="m-promo-role"
                style={{ animationDelay: `${120 + index * 80}ms` }}
              >
                {role}
              </li>
            ))}
        </ul>
        <h2 id={titleId} className="m-promo-title">
          {promo.title}
        </h2>

        <ul className="m-promo-points">
          <li className="m-promo-point" style={{ animationDelay: '220ms' }}>
            <span className="m-promo-point-icon" aria-hidden>
              <Clock size={14} />
            </span>
            <span>{promo.point1}</span>
          </li>
          <li className="m-promo-point" style={{ animationDelay: '300ms' }}>
            <span className="m-promo-point-icon" aria-hidden>
              <ShieldCheck size={14} />
            </span>
            <span>{promo.point2}</span>
          </li>
        </ul>

        <div className="m-promo-actions">
          <Link
            href={applyHref}
            className="m-btn m-btn--primary m-promo-cta"
            onClick={() => setDismissed(true)}
          >
            <span>{promo.cta}</span>
            <ArrowRight className="m-btn-arrow" size={16} aria-hidden />
          </Link>
          <Link
            href={learnHref}
            className="m-promo-secondary"
            onClick={() => setDismissed(true)}
          >
            {promo.secondary}
          </Link>
        </div>

        <p className="m-promo-note">{promo.note}</p>
      </div>
    </aside>
  );
}
