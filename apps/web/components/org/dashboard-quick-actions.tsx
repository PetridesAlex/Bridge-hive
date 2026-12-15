'use client';

import { type QuickAction } from '@bridge-hive/domain';
import {
  ArrowUpRight,
  CalendarPlus,
  ChevronDown,
  ClipboardCheck,
  MapPin,
  PlusCircle,
  Sparkles,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { cn } from '@/lib/utils';

const ICONS = {
  'create-shift': PlusCircle,
  'create-multiple-shifts': CalendarPlus,
  'review-timesheets': ClipboardCheck,
  'manage-locations': MapPin,
  payments: Wallet,
} as const;

const TONE_ICON = {
  teal: 'bg-bh-teal-soft/80 text-bh-teal-strong',
  honey: 'bg-bh-honey-soft/80 text-bh-honey-strong',
  navy: 'bg-[#071d30]/10 text-[#071d30]',
  info: 'bg-bh-accent-blue-soft/80 text-bh-accent-blue',
} as const;

export function DashboardQuickActions({
  actions,
}: {
  actions: QuickAction[];
}) {
  const [open, setOpen] = useState(true);

  if (actions.length === 0) return null;

  const featured = actions.find((action) => action.id === 'create-shift') ?? actions[0]!;
  const rest = actions.filter((action) => action.id !== featured.id);
  const FeaturedIcon = ICONS[featured.id as keyof typeof ICONS] ?? PlusCircle;

  return (
    <section
      className="bh-org-surface-glass relative overflow-hidden"
      aria-labelledby="quick-actions-heading"
    >
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -left-8 -top-10 h-24 w-24 rounded-full bg-[#16a6b6]/18 blur-2xl"
      />
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -bottom-10 -right-6 h-20 w-20 rounded-full bg-[#e4b334]/16 blur-2xl"
        style={{ animationDelay: '-6s' }}
      />

      <div className="relative border-b border-white/45 px-4 py-3.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="quick-actions-list"
          className="relative flex w-full items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4b334]/70"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_16px_rgba(228,179,52,0.3)] ring-1 ring-white/50">
            <Sparkles className="h-4 w-4" strokeWidth={2.4} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span
                id="quick-actions-heading"
                className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0a5f69]"
              >
                Quick actions
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/55 bg-white/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#0a5f69] backdrop-blur-sm">
                <span
                  className="bh-soft-pulse h-1.5 w-1.5 rounded-full bg-[#16a6b6]"
                  aria-hidden
                />
                Live
              </span>
            </span>
            <span className="mt-0.5 block text-[15px] font-semibold tracking-tight text-[#071d30]">
              Jump straight into common tasks
            </span>
          </span>
          <span className="mt-1 inline-flex items-center gap-2">
            <span className="bh-tabular rounded-full border border-white/55 bg-white/50 px-2 py-0.5 text-[11px] font-bold text-[#071d30] backdrop-blur-sm">
              {actions.length}
            </span>
            <ChevronDown
              className={cn(
                'h-4 w-4 text-[#4a6270] transition-transform duration-300',
                open ? 'rotate-180' : 'rotate-0',
              )}
              aria-hidden
            />
          </span>
        </button>
      </div>

      <div
        id="quick-actions-list"
        className={cn(
          'grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="relative space-y-2 p-3 sm:p-3.5">
            <Link
              href={featured.href}
              className="bh-drop-in group flex items-center gap-3 rounded-xl border border-white/60 bg-white/55 px-3 py-2.5 text-[#071d30] shadow-[0_10px_22px_rgba(7,29,48,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#e4b334]/45 hover:bg-white/75 hover:shadow-[0_14px_28px_rgba(7,29,48,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bh-teal motion-reduce:hover:translate-y-0"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]">
                <FeaturedIcon className="h-4 w-4" strokeWidth={2.4} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold tracking-tight">
                  {featured.title}
                </span>
                <span className="mt-0.5 block text-[12px] leading-4 text-[#4a6270]">
                  {featured.description}
                </span>
              </span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-[#0a5f69] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden
              />
            </Link>

            {rest.length > 0 ? (
              <ul className="space-y-1.5">
                {rest.map((action, index) => {
                  const Icon = ICONS[action.id as keyof typeof ICONS] ?? PlusCircle;
                  return (
                    <li
                      key={action.id}
                      className="bh-drop-in"
                      style={{ animationDelay: `${90 + index * 70}ms` }}
                    >
                      <Link
                        href={action.href}
                        className="group flex items-center gap-3 rounded-xl border border-transparent bg-white/40 px-3 py-2.5 text-[#071d30] shadow-[0_1px_2px_rgba(7,29,48,0.04)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-white/70 hover:bg-white/70 hover:shadow-[0_8px_18px_rgba(7,29,48,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bh-teal motion-reduce:hover:translate-y-0"
                      >
                        <span
                          className={cn(
                            'grid h-9 w-9 shrink-0 place-items-center rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]',
                            TONE_ICON[action.tone],
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold tracking-tight">
                            {action.title}
                          </span>
                          <span className="mt-0.5 block text-[12px] leading-4 text-[#4a6270]">
                            {action.description}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="h-4 w-4 shrink-0 text-bh-text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-bh-teal-strong"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
