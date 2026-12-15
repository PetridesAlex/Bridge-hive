'use client';

import {
  Activity,
  CalendarPlus,
  CalendarRange,
  ClipboardCheck,
  Globe2,
  Layers,
  LayoutGrid,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { OrganizationActivityChart } from '@/components/org/charts';
import { CountUp } from '@/components/org/count-up';
import { cn } from '@/lib/utils';
import {
  isOrgActivityRangeDays,
  type OrgActivityRangeDays,
  type OrgActivitySeries,
} from '@bridge-hive/domain';

const RANGES: OrgActivityRangeDays[] = [7, 30, 90];

type MetricFocus = 'all' | 'created' | 'acceptances' | 'workers' | 'approved';

const FOCUS_OPTIONS: Array<{
  id: MetricFocus;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'all', label: 'All metrics', icon: LayoutGrid },
  { id: 'created', label: 'Created', icon: CalendarPlus },
  { id: 'acceptances', label: 'Acceptances', icon: Layers },
  { id: 'workers', label: 'Workers', icon: Users },
  { id: 'approved', label: 'Approved', icon: ClipboardCheck },
];

export function OrganizationActivityPanel({
  seriesByRange,
  loadError,
  createShiftHref,
}: {
  seriesByRange: Record<OrgActivityRangeDays, OrgActivitySeries>;
  loadError: boolean;
  createShiftHref: string;
}) {
  const [rangeDays, setRangeDays] = useState<OrgActivityRangeDays>(30);
  const [focus, setFocus] = useState<MetricFocus>('all');
  const [tableOpen, setTableOpen] = useState(false);

  const series = seriesByRange[rangeDays];
  const hasActivity = useMemo(
    () =>
      series.totals.shiftsCreated +
        series.totals.acceptances +
        series.totals.timesheetsApproved >
      0,
    [series],
  );

  const statusBits = Object.entries(series.totals.statusBreakdown)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([status, n]) => `${n} ${status.replace(/_/g, ' ')}`);

  const sparkCreated = series.buckets.map((b) => b.shiftsCreated);
  const sparkAcceptances = series.buckets.map((b) => b.acceptances);
  const sparkWorkers = series.buckets.map((b) => b.participatingWorkers);
  const sparkApproved = series.buckets.map((b) => b.timesheetsApproved);

  if (loadError) {
    return (
      <section className="overflow-hidden rounded-[1.35rem] border border-bh-danger/25 bg-white/55 p-5 shadow-[0_16px_36px_rgba(7,29,48,0.08)] backdrop-blur-xl sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-bh-danger">
          Organization activity
        </p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-bh-text">
          Couldn’t load activity
        </h2>
        <p className="mt-3 text-sm text-bh-text-secondary">
          Historical activity could not be loaded. This is not a zero-activity
          result — refresh the page to retry.
        </p>
      </section>
    );
  }

  return (
    <section className="bh-org-surface-glass relative overflow-hidden">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent"
      />
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-[#16a6b6]/18 blur-3xl"
      />
      <span
        aria-hidden
        className="bh-orb-drift pointer-events-none absolute -bottom-16 right-8 h-40 w-40 rounded-full bg-[#e4b334]/14 blur-3xl"
        style={{ animationDelay: '-7s' }}
      />

      <div className="relative border-b border-white/45 px-5 py-5 sm:px-6 sm:py-6">
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 max-w-2xl items-start gap-3">
            <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#7adceb] via-[#16a6b6] to-[#0a5f69] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_10px_18px_rgba(22,166,182,0.28)] ring-1 ring-white/50">
              <Activity className="h-[18px] w-[18px]" strokeWidth={2.4} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#0a5f69]">
                Historical pulse
                <span className="inline-flex items-center gap-1 rounded-full border border-white/55 bg-white/45 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.14em] text-[#0a5f69] backdrop-blur-sm">
                  <span
                    aria-hidden
                    className="bh-soft-pulse h-1.5 w-1.5 rounded-full bg-[#16a6b6]"
                  />
                  Live
                </span>
              </p>
              <h2 className="mt-1 text-[18px] font-bold leading-tight tracking-tight text-[#071d30] sm:text-[20px]">
                Organization activity
              </h2>
              <p className="mt-1.5 max-w-xl text-[13px] leading-5 text-[#4a6270]">
                Shifts created, acceptances, participating workers, and timesheet
                approvals in your organization timezone — not page views.
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/55 bg-white/45 px-2.5 py-1 text-[11px] font-semibold text-[#071d30] backdrop-blur-sm">
                  <CalendarRange className="h-3.5 w-3.5 text-[#0a5f69]" aria-hidden />
                  {series.periodLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/55 bg-white/45 px-2.5 py-1 text-[11px] font-semibold text-[#071d30] backdrop-blur-sm">
                  <Globe2 className="h-3.5 w-3.5 text-[#0a5f69]" aria-hidden />
                  {series.timeZone}
                </span>
                <span className="bh-tabular inline-flex items-center rounded-full bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] px-2.5 py-1 text-[11px] font-bold text-[#071d30] shadow-[0_6px_14px_rgba(228,179,52,0.28)] ring-1 ring-white/50">
                  {series.totals.shiftsCreated} created
                </span>
                <span className="bh-tabular inline-flex items-center rounded-full border border-white/55 bg-white/45 px-2.5 py-1 text-[11px] font-semibold text-[#071d30] backdrop-blur-sm">
                  {series.totals.acceptances} accepted
                </span>
                <span className="inline-flex items-center rounded-full border border-white/45 bg-white/35 px-2.5 py-1 text-[11px] font-medium text-[#4a6270] backdrop-blur-sm">
                  Prior {series.priorPeriodLabel}
                </span>
              </div>
            </div>
          </div>

          <div
            className="relative grid h-12 shrink-0 grid-cols-3 self-start rounded-xl border border-white/55 bg-white/40 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md"
            role="group"
            aria-label="Activity period"
          >
            <span
              aria-hidden
              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-lg bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] shadow-[0_8px_16px_rgba(228,179,52,0.32)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ transform: `translateX(${RANGES.indexOf(rangeDays) * 100}%)` }}
            />
            {RANGES.map((days) => {
              const selected = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (isOrgActivityRangeDays(days)) setRangeDays(days);
                  }}
                  className={cn(
                    'relative z-[1] min-w-[3.5rem] rounded-lg px-3.5 py-2 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4b334] focus-visible:ring-offset-2',
                    selected
                      ? 'text-[#071d30]'
                      : 'text-[#4a6270] hover:text-[#071d30]',
                  )}
                >
                  {days} d
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="relative space-y-5 px-5 py-5 sm:px-6 sm:py-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TotalChip
            label="Shifts created"
            unit="shifts"
            value={series.totals.shiftsCreated}
            prior={series.priorTotals.shiftsCreated}
            hint={
              statusBits.length > 0
                ? `Status mix: ${statusBits.join(', ')}`
                : 'Includes drafts; status is current'
            }
            accent="teal"
            icon={<CalendarPlus className="h-4 w-4" aria-hidden />}
            sparkline={sparkCreated}
            selected={focus === 'created'}
            onSelect={() =>
              setFocus((prev) => (prev === 'created' ? 'all' : 'created'))
            }
          />
          <TotalChip
            label="Shift acceptances"
            unit="acceptances"
            value={series.totals.acceptances}
            prior={series.priorTotals.acceptances}
            hint="By accepted_at · includes later withdrawn"
            accent="blue"
            icon={<UserCheck className="h-4 w-4" aria-hidden />}
            sparkline={sparkAcceptances}
            selected={focus === 'acceptances'}
            onSelect={() =>
              setFocus((prev) =>
                prev === 'acceptances' ? 'all' : 'acceptances',
              )
            }
          />
          <TotalChip
            label="Participating workers"
            unit="workers"
            value={series.totals.participatingWorkers}
            prior={series.priorTotals.participatingWorkers}
            hint="Distinct workers who accepted"
            accent="honey"
            icon={<Users className="h-4 w-4" aria-hidden />}
            sparkline={sparkWorkers}
            selected={focus === 'workers'}
            onSelect={() =>
              setFocus((prev) => (prev === 'workers' ? 'all' : 'workers'))
            }
          />
          <TotalChip
            label="Timesheets approved"
            unit="approvals"
            value={series.totals.timesheetsApproved}
            prior={series.priorTotals.timesheetsApproved}
            hint="Approved via reviewed_at"
            accent="navy"
            icon={<ClipboardCheck className="h-4 w-4" aria-hidden />}
            sparkline={sparkApproved}
            selected={focus === 'approved'}
            onSelect={() =>
              setFocus((prev) => (prev === 'approved' ? 'all' : 'approved'))
            }
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] font-medium text-[#4a6270]">
            Focus one metric on the chart · Prior window:{' '}
            <span className="font-semibold text-[#071d30]">{series.priorPeriodLabel}</span>
          </p>
          <div
            className="inline-flex w-fit flex-wrap gap-1 rounded-2xl border border-white/55 bg-white/40 p-1 shadow-[0_8px_20px_rgba(7,29,48,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md"
            role="group"
            aria-label="Chart metrics"
          >
            {FOCUS_OPTIONS.map((opt) => {
              const selected = focus === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFocus(opt.id)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold transition-[background-color,color,box-shadow] duration-200 motion-reduce:transition-none',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a6b6] focus-visible:ring-offset-1',
                    selected
                      ? 'bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[0_8px_16px_rgba(228,179,52,0.28)]'
                      : 'bg-transparent text-[#4a6270] hover:bg-white/50 hover:text-[#071d30]',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5',
                      selected ? 'text-[#071d30]' : 'text-[#4a6270]/70',
                    )}
                    aria-hidden
                  />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-[1.25rem] border border-white/60 bg-white/35 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_14px_30px_rgba(7,29,48,0.06)] backdrop-blur-md sm:p-4">
          <OrganizationActivityChart
            series={series}
            focus={focus}
            emptyHref={createShiftHref}
            hasActivity={hasActivity}
          />
        </div>

        <div>
          <button
            type="button"
            className="inline-flex items-center rounded-xl border border-white/55 bg-white/50 px-3.5 py-2 text-sm font-semibold text-[#071d30] shadow-[0_10px_20px_rgba(7,29,48,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-md transition-colors hover:bg-white/70"
            aria-expanded={tableOpen}
            onClick={() => setTableOpen((v) => !v)}
          >
            {tableOpen ? 'Hide data table' : 'Show data table'}
          </button>
          {tableOpen ? (
            <div className="mt-3 overflow-x-auto rounded-xl border border-white/55 bg-white/45 ring-1 ring-white/40 backdrop-blur-md">
              <table className="min-w-full text-left text-sm">
                <caption className="sr-only">
                  Organization activity by {series.granularity} for{' '}
                  {series.periodLabel}
                </caption>
                <thead className="border-b border-white/50 bg-white/40 text-[11px] uppercase tracking-[0.12em] text-[#4a6270]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Period</th>
                    <th className="px-3 py-2.5 font-semibold">Created</th>
                    <th className="px-3 py-2.5 font-semibold">Acceptances</th>
                    <th className="px-3 py-2.5 font-semibold">Workers</th>
                    <th className="px-3 py-2.5 font-semibold">Approved</th>
                  </tr>
                </thead>
                <tbody>
                  {series.buckets.map((b, index) => (
                    <tr
                      key={b.key}
                      className={cn(
                        'border-b border-white/40 last:border-0',
                        index % 2 === 1 ? 'bg-white/30' : 'bg-transparent',
                      )}
                    >
                      <td className="px-3 py-2.5 font-semibold text-bh-text">
                        {b.label}
                      </td>
                      <td className="bh-tabular px-3 py-2.5 text-bh-text-secondary">
                        {b.shiftsCreated}
                      </td>
                      <td className="bh-tabular px-3 py-2.5 text-bh-text-secondary">
                        {b.acceptances}
                      </td>
                      <td className="bh-tabular px-3 py-2.5 text-bh-text-secondary">
                        {b.participatingWorkers}
                      </td>
                      <td className="bh-tabular px-3 py-2.5 text-bh-text-secondary">
                        {b.timesheetsApproved}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="sr-only">
              <table>
                <caption>
                  Organization activity by {series.granularity} for{' '}
                  {series.periodLabel}
                </caption>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Created</th>
                    <th>Acceptances</th>
                    <th>Workers</th>
                    <th>Approved</th>
                  </tr>
                </thead>
                <tbody>
                  {series.buckets.map((b) => (
                    <tr key={b.key}>
                      <td>{b.label}</td>
                      <td>{b.shiftsCreated}</td>
                      <td>{b.acceptances}</td>
                      <td>{b.participatingWorkers}</td>
                      <td>{b.timesheetsApproved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function MiniSparkline({
  values,
  stroke,
  fill,
}: {
  values: number[];
  stroke: string;
  fill: string;
}) {
  const width = 120;
  const height = 36;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values.map((v, i) => {
    const x = i * step;
    const y = height - (v / max) * (height - 4) - 2;
    return `${x},${y}`;
  });
  const line = points.join(' ');
  const area = `0,${height} ${line} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-9 w-full"
      aria-hidden
      preserveAspectRatio="none"
    >
      <polyline points={area} fill={fill} opacity={0.35} stroke="none" />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TotalChip({
  label,
  unit,
  value,
  prior,
  hint,
  accent,
  icon,
  sparkline,
  selected,
  onSelect,
}: {
  label: string;
  unit: string;
  value: number;
  prior: number;
  hint: string;
  accent: 'teal' | 'blue' | 'honey' | 'navy';
  icon: ReactNode;
  sparkline: number[];
  selected: boolean;
  onSelect: () => void;
}) {
  const delta = value - prior;
  const pct =
    prior > 0 ? Math.round((delta / prior) * 100) : value > 0 ? 100 : 0;
  const up = delta > 0;
  const flat = delta === 0;

  const accents = {
    teal: {
      bar: 'bg-bh-teal',
      orb: 'bg-[#16a6b6]/18',
      card: 'bg-[linear-gradient(165deg,rgba(22,166,182,0.14)_0%,rgba(255,255,255,0.42)_52%,rgba(232,242,250,0.28)_100%)]',
      icon: 'bg-[linear-gradient(140deg,#0b6f7c_0%,#2cc7d6_100%)] text-white shadow-[0_8px_16px_rgba(19,163,180,0.28)] ring-1 ring-white/45',
      stroke: '#087f8c',
      fill: 'rgba(22,166,182,0.16)',
      progress: 'bg-bh-teal',
      delta: 'border-white/55 bg-white/50 text-bh-teal-strong',
    },
    blue: {
      bar: 'bg-[#2563eb]',
      orb: 'bg-[#2563eb]/14',
      card: 'bg-[linear-gradient(165deg,rgba(37,99,235,0.12)_0%,rgba(255,255,255,0.44)_52%,rgba(232,242,250,0.28)_100%)]',
      icon: 'bg-[linear-gradient(140deg,#1d4ed8_0%,#60a5fa_100%)] text-white shadow-[0_8px_16px_rgba(37,99,235,0.28)] ring-1 ring-white/45',
      stroke: '#2563eb',
      fill: 'rgba(37,99,235,0.12)',
      progress: 'bg-[#2563eb]',
      delta: 'border-white/55 bg-white/50 text-[#1d4ed8]',
    },
    honey: {
      bar: 'bg-[#e4b334]',
      orb: 'bg-[#e4b334]/20',
      card: 'bg-[linear-gradient(165deg,rgba(228,179,52,0.16)_0%,rgba(255,255,255,0.44)_52%,rgba(232,242,250,0.28)_100%)]',
      icon: 'bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_16px_rgba(228,179,52,0.32)] ring-1 ring-white/50',
      stroke: '#c9920f',
      fill: 'rgba(228,179,52,0.18)',
      progress: 'bg-[#e4b334]',
      delta: 'border-white/55 bg-white/50 text-[#a56800]',
    },
    navy: {
      bar: 'bg-[#16384f]',
      orb: 'bg-[#16384f]/14',
      card: 'bg-[linear-gradient(165deg,rgba(22,56,79,0.1)_0%,rgba(255,255,255,0.46)_52%,rgba(232,242,250,0.28)_100%)]',
      icon: 'bg-[linear-gradient(140deg,#16384f_0%,#2a5570_100%)] text-[#e4b334] shadow-[0_8px_16px_rgba(7,29,48,0.22)] ring-1 ring-white/40',
      stroke: '#16384f',
      fill: 'rgba(22,56,79,0.12)',
      progress: 'bg-[#16384f]',
      delta: 'border-white/55 bg-white/50 text-[#16384f]',
    },
  } as const;

  const theme = accents[accent];
  const barWidth = Math.min(100, Math.max(8, Math.abs(pct)));

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'group relative overflow-hidden rounded-[1.25rem] border border-white/60 px-3.5 py-3.5 pl-4 text-left',
        'shadow-[0_12px_28px_rgba(7,29,48,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl saturate-150',
        'transition-[transform,background-color,box-shadow] duration-200',
        'hover:-translate-y-0.5 hover:shadow-[0_16px_32px_rgba(7,29,48,0.1)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e4b334] focus-visible:ring-offset-2',
        'motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        theme.card,
        selected &&
          'ring-2 ring-inset ring-[#e4b334]/65 shadow-[0_16px_32px_rgba(228,179,52,0.16)]',
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/85 to-transparent"
      />
      <span
        aria-hidden
        className={cn(
          'bh-orb-drift pointer-events-none absolute -right-6 -top-8 h-20 w-20 rounded-full blur-2xl',
          theme.orb,
        )}
      />
      <span
        aria-hidden
        className={cn('absolute inset-y-3 left-0 w-[3px] rounded-full', theme.bar)}
      />

      <div className="relative flex items-start justify-between gap-2">
        <span
          className={cn(
            'grid h-9 w-9 place-items-center rounded-xl',
            theme.icon,
          )}
        >
          {icon}
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm',
            theme.delta,
          )}
        >
          {flat ? null : up ? (
            <TrendingUp className="h-3 w-3" aria-hidden />
          ) : (
            <TrendingDown className="h-3 w-3" aria-hidden />
          )}
          {flat ? 'Flat' : `${up ? '+' : ''}${pct}%`}
        </span>
      </div>

      <p className="relative mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0a5f69]/80">
        {label}
      </p>
      <p className="relative bh-tabular mt-1 text-2xl font-bold tracking-tight text-[#071d30]">
        <CountUp value={value} />{' '}
        <span className="text-sm font-semibold text-[#4a6270]">{unit}</span>
      </p>

      <div className="relative mt-2">
        <MiniSparkline
          values={sparkline}
          stroke={theme.stroke}
          fill={theme.fill}
        />
      </div>

      <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-white/45 ring-1 ring-white/50">
        <div
          className={cn('bh-cal-bar h-full rounded-full', theme.progress)}
          style={{ width: `${flat ? 12 : barWidth}%` }}
        />
      </div>

      <p className="relative mt-2 text-xs font-semibold text-[#071d30]">
        {flat
          ? 'Same as prior period'
          : `${delta > 0 ? '+' : ''}${delta} vs prior period`}
      </p>
      <p className="relative mt-1 text-[11px] leading-4 text-[#4a6270]">
        {hint}
      </p>
    </button>
  );
}
