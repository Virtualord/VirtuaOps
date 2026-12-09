import {
  formatCurrency as formatSharedCurrency,
  formatDateTime as formatSharedDateTime,
  formatIndianDate,
  formatInteger,
  formatPercent as formatSharedPercent,
  formatRelativeTime,
  formatTime as formatSharedTime,
} from '@virtuaops/shared';

export function formatCurrency(amount: string | number, currency = 'INR'): string {
  return formatSharedCurrency(amount, currency);
}

export function formatNumber(value: number | string): string {
  return formatInteger(value);
}

export function formatPercent(value: number | null | undefined): string {
  return formatSharedPercent(value);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return formatIndianDate(value);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return formatSharedDateTime(value);
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return formatSharedTime(value);
}

export function formatRelative(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return formatRelativeTime(value);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function humanize(value: string): string {
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatDuration(from: string | Date, to?: string | Date | null): string {
  const start = new Date(from).getTime();
  const end = to ? new Date(to).getTime() : Date.now();
  const seconds = Math.max(0, Math.round((end - start) / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes < 60) return `${minutes}m ${remainder}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function truncate(value: string, length = 160): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length - 1).trimEnd()}…`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}
