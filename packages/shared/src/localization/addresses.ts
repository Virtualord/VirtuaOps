import { DEFAULT_COUNTRY_NAME } from './config';

export interface IndianAddress {
  /** Flat / house number and building name. */
  line1: string;
  /** Street, locality or landmark line. */
  line2?: string | null;
  locality?: string | null;
  city: string;
  /** State or union territory. `region` is accepted for older records. */
  state?: string | null;
  region?: string | null;
  /** Six-digit Indian PIN code. `postalCode` is accepted for older records. */
  pinCode?: string | null;
  postalCode?: string | null;
  country?: string | null;
  landmark?: string | null;
}

const INDIAN_PIN_PATTERN = /^[1-9]\d{5}$/;

export function isValidIndianPinCode(value: string | null | undefined): boolean {
  return Boolean(value && INDIAN_PIN_PATTERN.test(value.trim()));
}

export function normalizeIndianPinCode(value: string): string {
  return value.replace(/\s+/g, '');
}

export function addressState(address: IndianAddress): string {
  return (address.state ?? address.region ?? '').trim();
}

export function addressPinCode(address: IndianAddress): string {
  return (address.pinCode ?? address.postalCode ?? '').trim();
}

export function formatAddressLines(address: IndianAddress): string[] {
  const pin = addressPinCode(address);
  const state = addressState(address);
  const cityState = [address.city, state].filter(Boolean).join(', ');
  return [
    address.line1,
    address.line2,
    address.landmark ? `Landmark: ${address.landmark}` : '',
    address.locality && address.locality !== address.line2 ? address.locality : '',
    [cityState, pin].filter(Boolean).join(' — '),
    address.country?.toUpperCase() === 'IN' || !address.country
      ? DEFAULT_COUNTRY_NAME
      : address.country,
  ].filter((line): line is string => Boolean(line && line.trim()));
}

/**
 * Indian postal layout:
 * Customer Name
 * Flat / House Number
 * Building / Apartment
 * Street / Locality
 * City
 * State
 * PIN Code
 * India
 */
export function formatIndianAddress(address: IndianAddress, recipientName?: string): string {
  return [recipientName, ...formatAddressLines(address)].filter(Boolean).join('\n');
}

export const DEMO_ADDRESS_DISCLAIMER =
  'Simulated demonstration address. Not suitable for real shipping or courier APIs.';

export function isDemoPinCode(value: string | null | undefined): boolean {
  // Seed PINs use real-looking six-digit codes; the record-level isDemo flag is
  // the authoritative marker. This helper intentionally does not guess.
  return isValidIndianPinCode(value);
}
