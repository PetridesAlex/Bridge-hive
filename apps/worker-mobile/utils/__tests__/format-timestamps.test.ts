import { dueDateCopy } from '@bridge-hive/domain';

import {
  formatDate,
  formatShortDate,
  formatTimeRange,
  isoDateFromTimestamp,
  parseTimestamp,
} from '@/utils/format';

const POSTGRES_TEXT = '2026-12-22 15:40:00.123456+02';
const ISO_OFFSET = '2026-12-22T13:40:00.123456+00:00';
const ISO_Z = '2026-12-22T13:40:00.123Z';

describe('shared timestamp helpers', () => {
  it('parses the reported Postgres text format to the same instant as ISO', () => {
    const postgres = parseTimestamp(POSTGRES_TEXT);
    const iso = parseTimestamp(ISO_OFFSET);
    expect(postgres).not.toBeNull();
    expect(iso).not.toBeNull();
    expect(postgres?.toISOString()).toBe(iso?.toISOString());
    expect(postgres?.toISOString()).toBe('2026-12-22T13:40:00.123Z');
  });

  it('parses ISO timestamps with Z or explicit offsets', () => {
    expect(parseTimestamp(ISO_Z)?.toISOString()).toBe('2026-12-22T13:40:00.123Z');
    expect(parseTimestamp('2026-12-22T15:40:00+02:00')?.toISOString()).toBe(
      '2026-12-22T13:40:00.000Z',
    );
  });

  it('returns null for missing or malformed values instead of substituting today', () => {
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp(undefined)).toBeNull();
    expect(parseTimestamp('')).toBeNull();
    expect(parseTimestamp('not-a-date')).toBeNull();
    expect(parseTimestamp('2026-13-40 99:99:99+00')).toBeNull();
  });

  it('preserves timezone offsets rather than dropping them', () => {
    const utc = parseTimestamp('2026-07-15T07:00:00+00:00');
    const nicosia = parseTimestamp('2026-07-15T10:00:00+03:00');
    expect(utc?.getTime()).toBe(nicosia?.getTime());
  });

  it('formats Home, shift and invoice timestamps from ISO and Postgres text', () => {
    expect(isoDateFromTimestamp(ISO_OFFSET)).toBe('2026-12-22');
    expect(isoDateFromTimestamp(POSTGRES_TEXT)).toBe('2026-12-22');
    expect(formatTimeRange(ISO_OFFSET, '2026-12-22T21:40:00.123456+00:00')).toBe(
      '15:40 – 23:40',
    );
    expect(formatTimeRange(POSTGRES_TEXT, '2026-12-22 21:40:00+00')).toBe(
      '15:40 – 23:40',
    );
    expect(formatDate(ISO_OFFSET)).toContain('December');
    expect(formatShortDate(ISO_OFFSET)).toMatch(/22/);
    expect(formatShortDate(POSTGRES_TEXT)).toBe(formatShortDate(ISO_OFFSET));
    expect(dueDateCopy(ISO_OFFSET, new Date('2026-12-20T12:00:00Z'))).toMatch(/Due in/);
  });

  it('does not throw or substitute today when Home, shift or invoice dates are invalid', () => {
    expect(() => isoDateFromTimestamp('not-a-date')).not.toThrow();
    expect(isoDateFromTimestamp('not-a-date')).toBe('not-a-date');
    expect(formatTimeRange('bad-start', 'bad-end')).toBe('bad-start – bad-end');
    expect(formatShortDate('')).toBe('Invalid date');
    expect(formatDate('malformed-due-at')).toBe('malformed-due-at');
  });
});
