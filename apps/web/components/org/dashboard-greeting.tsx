'use client';

import { CalendarDays } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { cn } from '@/lib/utils';

const LETTER_IN_MS = 680;
const STAGGER_MS = 28;
const ENTRANCE_BASE_MS = 40;

function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? '').slice(0, 2);
  return letters.toUpperCase() || 'BH';
}

function AnimatedGreetingLine({
  greeting,
  firstName,
  animate,
}: {
  greeting: string;
  firstName: string;
  animate: boolean;
}) {
  const greetingChars = useMemo(() => `${greeting},`.split(''), [greeting]);
  const nameChars = useMemo(() => firstName.split(''), [firstName]);
  const greetingDoneMs =
    ENTRANCE_BASE_MS + Math.max(greetingChars.length - 1, 0) * STAGGER_MS + 80;

  return (
    <>
      <span className="sr-only">
        {greeting}, {firstName}
      </span>
      <span aria-hidden className="inline">
        {greetingChars.map((char, index) => {
          const entranceDelay = ENTRANCE_BASE_MS + index * STAGGER_MS;
          const waveDelay = entranceDelay + LETTER_IN_MS + index * 48;
          return (
            <span
              key={`g-${char}-${index}`}
              className={cn('bh-org-greet-wave', animate && 'is-animate')}
              style={animate ? { animationDelay: `${waveDelay}ms` } : undefined}
            >
              <span
                className={cn(
                  'bh-org-greet-letter',
                  animate && 'is-animate',
                )}
                style={
                  animate ? { animationDelay: `${entranceDelay}ms` } : undefined
                }
              >
                {char}
              </span>
            </span>
          );
        })}
        <span className="inline-block w-[0.28em]" />
        {nameChars.map((char, index) => {
          const entranceDelay = greetingDoneMs + index * STAGGER_MS;
          const waveDelay = entranceDelay + LETTER_IN_MS + index * 48;
          return (
            <span
              key={`n-${char}-${index}`}
              className={cn('bh-org-greet-wave', animate && 'is-animate')}
              style={animate ? { animationDelay: `${waveDelay}ms` } : undefined}
            >
              <span
                className={cn(
                  'bh-org-greet-letter is-name',
                  animate && 'is-animate',
                )}
                style={
                  animate ? { animationDelay: `${entranceDelay}ms` } : undefined
                }
              >
                {char}
              </span>
            </span>
          );
        })}
      </span>
    </>
  );
}

export function DashboardGreeting({
  firstName,
  orgName,
  dateLabel,
  weekLabel,
  greeting,
}: {
  firstName: string;
  orgName: string;
  orgLogoUrl?: string | null;
  dateLabel: string;
  weekLabel?: string;
  greeting: string;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduceMotion(media.matches);
    setReady(true);
    const onChange = () => setReduceMotion(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const animate = ready && !reduceMotion;

  return (
    <div className="relative overflow-hidden rounded-[1.35rem] border border-white/55 bg-gradient-to-br from-white/55 via-white/35 to-[#e8f2fa]/40 px-5 py-6 shadow-[0_18px_40px_rgba(7,29,48,0.08),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl saturate-150 sm:px-6 sm:py-7 lg:px-8">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent"
      />
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -left-10 -top-12 h-40 w-40 rounded-full bg-[#16a6b6]/20 blur-3xl"
      />
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -bottom-16 right-8 h-36 w-36 rounded-full bg-[#e4b334]/18 blur-3xl"
        style={{ animationDelay: '-7s' }}
      />

      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div
            aria-hidden
            className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[15px] font-bold tracking-[0.08em] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_10px_22px_rgba(228,179,52,0.32)] ring-1 ring-white/60 sm:flex"
          >
            {initialsFor(orgName)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold uppercase tracking-[0.18em] text-[#0a5f69]">
              Organization workspace
              <span className="mx-2 text-[#91a8b5]" aria-hidden>
                ·
              </span>
              <span className="font-semibold normal-case tracking-[-0.01em] text-[#4a6270]">
                {orgName}
              </span>
            </p>
            <h1 className="relative mt-1.5 truncate text-[28px] font-bold leading-none tracking-[-0.04em] text-[#071d30] sm:text-[34px]">
              <AnimatedGreetingLine
                greeting={greeting}
                firstName={firstName}
                animate={animate}
              />
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute -bottom-2 left-0 h-[2px] w-[min(12rem,55%)] rounded-full bg-gradient-to-r from-[#e4b334] via-[#16a6b6] to-transparent',
                  animate && 'bh-org-greet-underline is-animate',
                )}
              />
            </h1>
            <p
              className={cn(
                'mt-2 text-[15px] font-medium text-[#4a6270]',
                animate && 'bh-fade-up-delay-2',
              )}
            >
              Overview of shifts, timesheets, and coverage for today.
            </p>
          </div>
        </div>

        <dl className="flex shrink-0 items-stretch self-start overflow-hidden rounded-2xl border border-white/60 bg-white/45 shadow-[0_10px_24px_rgba(7,29,48,0.06),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-md lg:self-center">
          <div className="flex items-center gap-3 px-4 py-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]">
              <CalendarDays className="h-4 w-4" strokeWidth={2.4} aria-hidden />
            </span>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0a5f69]">
                Today
              </dt>
              <dd className="text-sm font-semibold text-[#071d30]">{dateLabel}</dd>
            </div>
          </div>
          {weekLabel ? (
            <div className="flex flex-col justify-center border-l border-[#16384f]/10 px-4 py-3">
              <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0a5f69]">
                Period
              </dt>
              <dd className="bh-tabular text-sm font-semibold text-[#071d30]">
                {weekLabel}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </div>
  );
}
