import { INDIA_COUNTRY_CODE, INDIA_COUNTRY_ISO } from './config';

const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/;

/** Accepts +91, 0-prefixed or bare 10-digit Indian mobile numbers. */
export function normalizeIndianPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/[^\d]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return INDIAN_MOBILE_PATTERN.test(digits) ? digits : null;
}

export function isValidIndianPhone(value: string | null | undefined): boolean {
  return normalizeIndianPhone(value) !== null;
}

/** +91 98765 43210 */
export function formatIndianPhone(value: string | null | undefined): string {
  const digits = normalizeIndianPhone(value);
  if (!digits) return value?.trim() ?? '';
  return `${INDIA_COUNTRY_CODE} ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** Numeric country code and ISO code for a future phone/SMS integration. */
export function indianPhoneParts(
  value: string,
): { countryCode: string; nationalNumber: string } | null {
  const digits = normalizeIndianPhone(value);
  return digits ? { countryCode: INDIA_COUNTRY_CODE, nationalNumber: digits } : null;
}

/**
 * Seed numbers use the 90000 000xx block and are explicitly demonstration
 * data. They must never be used for real calls, SMS or WhatsApp messages.
 */
export function isDemoIndianPhone(value: string | null | undefined): boolean {
  const digits = normalizeIndianPhone(value);
  return Boolean(digits?.startsWith('9000000'));
}

export const DEMO_PHONE_DISCLAIMER =
  'Demonstration-only phone number. Do not use for calls, SMS or WhatsApp.';

export function formatIndianPhoneWithCountryIso(value: string): string {
  const parts = indianPhoneParts(value);
  return parts ? `${parts.countryCode} ${parts.nationalNumber} (${INDIA_COUNTRY_ISO})` : value;
}
