import { DEFAULT_LOCALE } from './config';

export function formatNumber(
  value: number | string,
  options?: Intl.NumberFormatOptions,
  locale = DEFAULT_LOCALE,
): string {
  return new Intl.NumberFormat(locale, options).format(Number(value));
}

/** Indian digit grouping: 1,00,000 rather than 100,000. */
export function formatIndianNumber(value: number | string): string {
  return formatNumber(value, { maximumFractionDigits: 2 });
}

export function formatInteger(value: number | string): string {
  return formatNumber(value, { maximumFractionDigits: 0 });
}

export function formatPercent(value: number | null | undefined, maximumFractionDigits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: 'percent',
    maximumFractionDigits,
  }).format(value / 100);
}
