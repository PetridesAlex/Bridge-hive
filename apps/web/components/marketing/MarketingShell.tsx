import { MarketingFooter } from '@/components/marketing/MarketingFooter';
import { MarketingLazyScroll } from '@/components/marketing/MarketingLazyScroll';
import { MarketingLogoIntro } from '@/components/marketing/MarketingLogoIntro';
import { MarketingNav } from '@/components/marketing/MarketingNav';
import { RecruitmentPromo } from '@/components/marketing/RecruitmentPromo';
import { MarketingStorageNotice } from '@/components/marketing/MarketingStorageNotice';
import type { MarketingDictionary } from '@/lib/marketing-i18n/dictionaries';
import type { MarketingLocale } from '@/lib/marketing-i18n/locales';
import { mayLoadOptionalTracking } from '@/lib/marketing/optional-tracking';

type MarketingShellProps = {
  locale: MarketingLocale;
  dictionary: MarketingDictionary;
  children: React.ReactNode;
};

export function MarketingShell({
  locale,
  dictionary,
  children,
}: MarketingShellProps) {
  // No analytics or advertising loader is mounted. A true result must fail
  // closed until a reviewed provider is added at this entry point.
  if (
    mayLoadOptionalTracking('analytics') ||
    mayLoadOptionalTracking('advertising')
  ) {
    throw new Error(
      'Optional tracking is not configured. Do not load a tag from the marketing shell.',
    );
  }

  return (
    <div className="marketing flex min-h-screen flex-col">
      <MarketingLazyScroll />
      <MarketingLogoIntro />
      <MarketingNav locale={locale} dictionary={dictionary} />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <MarketingFooter locale={locale} dictionary={dictionary} />
      <RecruitmentPromo promo={dictionary.recruitmentPromo} locale={locale} />
      <MarketingStorageNotice
        storageNotice={dictionary.storageNotice}
        locale={locale}
      />
    </div>
  );
}
