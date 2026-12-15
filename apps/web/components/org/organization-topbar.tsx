'use client';

import { useState } from 'react';

import { OrganizationSidebar } from '@/components/org/organization-sidebar';
import type { SwitcherOrg } from '@/components/org/organization-switcher';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import type { OrgNavCapabilities } from '@bridge-hive/domain';
import { orgDisplayFont } from '@/lib/org-display-font';
import { cn } from '@/lib/utils';

/** Mobile-only nav trigger — no sticky breadcrumb header. */
export function OrganizationTopbar({
  slug,
  current,
  memberships,
  capabilities,
  userLabel,
  userEmail,
}: {
  slug: string;
  orgName: string;
  orgLogoUrl?: string | null;
  current: SwitcherOrg;
  memberships: SwitcherOrg[];
  capabilities: OrgNavCapabilities;
  userLabel: string;
  userEmail?: string | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={menuOpen}
        aria-controls="org-mobile-nav"
        onClick={() => setMenuOpen((open) => !open)}
        className={cn(
          'group fixed left-4 top-4 z-40 flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl min-[1180px]:hidden',
          'border border-white/55 bg-white/45 text-[#071d30] shadow-[0_12px_28px_rgba(7,29,48,0.12),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl',
          'transition-all duration-300 ease-out',
          'hover:-translate-y-0.5 hover:bg-white/65 hover:shadow-[0_16px_32px_rgba(7,29,48,0.16)]',
          'active:translate-y-0 active:scale-[0.97]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bh-teal focus-visible:ring-offset-2',
          'motion-reduce:transition-none motion-reduce:hover:translate-y-0',
          menuOpen &&
            'border-[#e4b334]/45 bg-white/70 shadow-[0_14px_30px_rgba(228,179,52,0.22)]',
        )}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute -right-3 -top-3 h-10 w-10 rounded-full bg-[#e4b334]/20 blur-xl transition-opacity duration-300 group-hover:opacity-90"
        />
        <span className="relative flex h-3.5 w-4 flex-col justify-between" aria-hidden>
          <span
            className={cn(
              'block h-[1.5px] origin-center rounded-full bg-[#071d30] transition-all duration-300 ease-out',
              menuOpen ? 'translate-y-[6px] rotate-45' : 'w-full',
            )}
          />
          <span
            className={cn(
              'block h-[1.5px] origin-center rounded-full bg-[#071d30]/85 transition-all duration-300 ease-out',
              menuOpen ? 'w-0 scale-x-0 opacity-0' : 'w-[70%]',
            )}
          />
          <span
            className={cn(
              'block h-[1.5px] origin-center rounded-full bg-[#071d30] transition-all duration-300 ease-out',
              menuOpen ? 'w-full -translate-y-[6px] -rotate-45' : 'w-[85%]',
            )}
          />
        </span>
      </button>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent
          showClose
          id="org-mobile-nav"
          className={cn(
            orgDisplayFont.variable,
            'left-0 top-0 h-full max-h-full w-[min(100%,280px)] translate-x-0 translate-y-0 rounded-none border-0 bg-[#071d30] p-0 sm:max-w-[280px]',
          )}
        >
          <DialogTitle className="sr-only">Organization navigation</DialogTitle>
          <OrganizationSidebar
            slug={slug}
            current={current}
            memberships={memberships}
            capabilities={capabilities}
            userLabel={userLabel}
            userEmail={userEmail}
            className="h-full w-full"
            onNavigate={() => setMenuOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
