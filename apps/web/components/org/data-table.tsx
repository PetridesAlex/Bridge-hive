import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

export function OrgTableShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'bh-org-surface-glass relative overflow-hidden',
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-px bg-gradient-to-r from-transparent via-white/90 to-transparent"
      />
      {children}
    </div>
  );
}

export function OrgTableHeadCell({
  icon: Icon,
  label,
  className,
  align = 'left',
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
  align?: 'left' | 'right';
}) {
  return (
    <th
      className={cn(
        'px-4 py-3.5',
        align === 'right' && 'text-right',
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex items-center gap-2',
          align === 'right' && 'justify-end',
        )}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/55 bg-white/50 text-bh-teal-strong shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-sm">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span>{label}</span>
      </span>
    </th>
  );
}

export const orgTableHeadClassName =
  'border-b border-white/45 bg-white/30 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#4a6270] backdrop-blur-md';

export const orgTableRowClassName =
  'group border-b border-white/35 transition-colors last:border-0 hover:bg-white/35';
