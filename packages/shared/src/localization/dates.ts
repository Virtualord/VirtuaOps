import { DEFAULT_TIME_ZONE } from './config';

type DateInput = string | number | Date;

function toDate(input: DateInput): Date {
  return input instanceof Date ? input : new Date(input);
}

export function isValidDate(input: DateInput): boolean {
  return !Number.isNaN(toDate(input).getTime());
}

/** 08 Dec 2026 — always evaluated in the requested timezone, never the host's. */
export function formatIndianDate(input: DateInput, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(toDate(input));
}

export const formatDate = formatIndianDate;

/** 08 Dec 2026, 15:30 — 24-hour time by default. */
export function formatDateTime(input: DateInput, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(toDate(input));
}

export function formatTime(input: DateInput, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(toDate(input));
}

/** ISO calendar date (YYYY-MM-DD) in the requested timezone. */
export function dateKeyInTimeZone(input: DateInput, timeZone = DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(toDate(input));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function formatRelativeTime(input: DateInput, now = new Date(), locale = 'en-IN'): string {
  const date = toDate(input);
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const thresholds: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.34, 'week'],
    [12, 'month'],
    [Number.POSITIVE_INFINITY, 'year'],
  ];

  let value = seconds;
  for (const [threshold, unit] of thresholds) {
    if (Math.abs(value) < threshold) {
      return formatter.format(Math.round(value), unit);
    }
    value /= threshold;
  }
  return formatter.format(Math.round(value), 'year');
}
