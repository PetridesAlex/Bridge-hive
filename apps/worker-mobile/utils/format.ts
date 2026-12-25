import { formatMoneyMinor } from '@bridge-hive/domain';

import { APP_CONFIG } from '@/constants/config';
import { getActiveIntlLocale, t } from '@/i18n';

const TZ = APP_CONFIG.timezone;
const INVALID_DATE_LABEL = 'Invalid date';

function localeTag() {
  return getActiveIntlLocale();
}

const POSTGRES_TEXT_TIMESTAMP =
  /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}(?::?\d{2})?|[+-]\d{4})?$/;

function normalizeOffset(offset: string): string {
  if (offset === 'Z') return 'Z';
  if (/^[+-]\d{2}$/.test(offset)) return `${offset}:00`;
  if (/^[+-]\d{4}$/.test(offset)) return `${offset.slice(0, 3)}:${offset.slice(3)}`;
  return offset;
}

/** Normalize Postgres text timestamps so Hermes and ISO parsers see the same instant. */
export function normalizeTimestampInput(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(POSTGRES_TEXT_TIMESTAMP);
  if (!match) return trimmed;
  const [, date, time, offset] = match;
  if (!offset) return `${date}T${time}`;
  return `${date}T${time}${normalizeOffset(offset)}`;
}

export function parseTimestamp(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(normalizeTimestampInput(trimmed));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function invalidDateLabel(value: string | Date | null | undefined): string {
  if (typeof value === 'string' && value.trim()) return value;
  return INVALID_DATE_LABEL;
}

function formatParsed(
  value: string | Date | null | undefined,
  format: (date: Date) => string,
): string {
  const date = parseTimestamp(value);
  if (!date) return invalidDateLabel(value);
  return format(date);
}

/** Format integer minor units (cents) using shared domain helper + active locale. */
export function formatMoney(amountMinor: number, currency: string = APP_CONFIG.currency): string {
  return formatMoneyMinor(amountMinor, currency, localeTag());
}

export function formatDate(
  value: string | Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return formatParsed(value, (date) =>
    new Intl.DateTimeFormat(localeTag(), {
      timeZone: TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...options,
    }).format(date),
  );
}

export function formatShortDate(value: string | Date): string {
  return formatParsed(value, (date) =>
    new Intl.DateTimeFormat(localeTag(), {
      timeZone: TZ,
      day: '2-digit',
      month: 'short',
    })
      .format(date)
      .toUpperCase(),
  );
}

export function formatTime(value: string | Date): string {
  if (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value)) return value;
  return formatParsed(value, (date) =>
    new Intl.DateTimeFormat(localeTag(), {
      timeZone: TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date),
  );
}

export function formatTimeRange(startsAt: string, endsAt: string): string {
  return `${formatTime(startsAt)} – ${formatTime(endsAt)}`;
}

export function formatDurationMinutes(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  if (hours === 1) return t('common.hourOne');
  return t('common.hours', { count: hours });
}

export function formatRelativeDate(value: string | Date): string {
  const date = parseTimestamp(value);
  if (!date) return invalidDateLabel(value);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.round(diffMs / 60000);
  if (diffMins < 1) return t('common.justNow');
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return formatShortDate(date);
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatDayLabel(dateStr: string, reference = new Date()): string {
  const date = parseLocalDate(dateStr);
  if (Number.isNaN(date.getTime())) return invalidDateLabel(dateStr);
  const today = startOfDay(reference);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const target = startOfDay(date);

  if (target.getTime() === today.getTime()) return t('common.today');
  if (target.getTime() === tomorrow.getTime()) return t('common.tomorrow');

  return new Intl.DateTimeFormat(localeTag(), {
    timeZone: TZ,
    weekday: 'long',
  }).format(date);
}

export function greetingForNow(now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      hour: 'numeric',
      hour12: false,
    }).format(now),
  );
  if (hour < 12) return t('common.goodMorning');
  if (hour < 18) return t('common.goodAfternoon');
  return t('common.goodEvening');
}

export function isNightShift(startsAt: string): boolean {
  const date = parseTimestamp(startsAt);
  if (!date) return false;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      hour: 'numeric',
      hour12: false,
    }).format(date),
  );
  return hour >= 18 || hour < 6;
}

export function isoDateFromTimestamp(value: string): string {
  const date = parseTimestamp(value);
  if (!date) return value;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Worker-facing payout status labels. Never treat reported_paid as Paid. */
export function payoutDisplayStatus(
  status: string,
): 'processing' | 'paid' | 'issue' {
  if (status === 'reconciled') return 'paid';
  if (
    status === 'overdue' ||
    status === 'disputed' ||
    status === 'failed' ||
    status === 'cancelled'
  ) {
    return 'issue';
  }
  return 'processing';
}

/** Mask an IBAN for display/storage. Never log or render full IBAN. */
export function maskIban(iban: string): string {
  const cleaned = iban.replace(/\s+/g, '').toUpperCase();
  if (cleaned.length < 8) return '••••';
  const country = cleaned.slice(0, 2);
  const last4 = cleaned.slice(-4);
  return `${country}••••${last4}`;
}
