'use client';

import { useLayoutEffect } from 'react';

const LAZY_SELECTOR =
  'main section.m-lazy-scroll, main section.m-band, main .m-flow-band, .m-footer.m-lazy-scroll, [data-m-lazy]';

const SKIP_SELECTOR =
  '.m-hero, .m-org-page-hero, .m-how-hero, .m-contact-hero, .m-policy-hero, [data-m-lazy-skip]';

function shouldSkip(el: Element) {
  return el.matches(SKIP_SELECTOR);
}

/** Sitewide once-in-view section entrances for marketing pages. */
export function MarketingLazyScroll() {
  useLayoutEffect(() => {
    const root = document.querySelector('.marketing');
    if (!root) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observed = new WeakSet<Element>();

    const reveal = (el: HTMLElement) => {
      el.classList.add('is-visible');
    };

    const observer = reduce
      ? null
      : new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const target = entry.target;
              if (!(target instanceof HTMLElement)) continue;
              reveal(target);
              observer?.unobserve(target);
            }
          },
          { rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
        );

    const bind = (el: Element) => {
      if (!(el instanceof HTMLElement)) return;
      if (shouldSkip(el)) {
        el.classList.add('m-lazy-scroll', 'is-visible');
        return;
      }

      el.classList.add('m-lazy-scroll');

      if (reduce) {
        reveal(el);
        return;
      }

      if (observed.has(el) || !observer) return;
      observed.add(el);

      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top < vh * 0.92 && rect.bottom > vh * 0.04) {
        reveal(el);
        return;
      }

      observer.observe(el);
    };

    const scan = () => {
      root.querySelectorAll(LAZY_SELECTOR).forEach(bind);
    };

    scan();

    const mutations = new MutationObserver(() => scan());
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      observer?.disconnect();
      mutations.disconnect();
    };
  }, []);

  return null;
}
