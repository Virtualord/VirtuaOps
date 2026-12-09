/**
 * Central India-first localization defaults.
 *
 * The product is English-first for now, but every formatter takes a locale and
 * timezone so a future Hindi (hi-IN) or multi-currency workspace can reuse the
 * same primitives without rewriting the UI.
 */
export const DEFAULT_LOCALE = 'en-IN';
export const DEFAULT_LANGUAGE = 'English';
export const DEFAULT_LANGUAGE_TAG = 'en';
export const DEFAULT_CURRENCY = 'INR';
export const DEFAULT_CURRENCY_SYMBOL = '₹';
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
export const DEFAULT_COUNTRY = 'IN';
export const DEFAULT_COUNTRY_NAME = 'India';
export const DEFAULT_ORGANIZATION_TIMEZONE = DEFAULT_TIME_ZONE;

export const INDIA_COUNTRY_CODE = '+91';
export const INDIA_COUNTRY_ISO = 'IN';

export const DEMO_DATA_DISCLAIMER =
  'Fictional demonstration data. Not a real customer, business, invoice or tax document.';
export const DEMO_INVOICE_NOTICE = 'Demo invoice — not a tax document';
export const DEMO_GSTIN_PREFIX = 'DEMO-GSTIN-';
export const DEMO_PAYMENT_REFERENCE_PREFIX = 'DEMO-';
export const DEMO_TRACKING_REFERENCE_PREFIX = 'DEMO-TRACK-';
export const SUPPORTED_PAYMENT_METHODS = [
  'UPI',
  'CASH_ON_DELIVERY',
  'CREDIT_CARD',
  'DEBIT_CARD',
  'NET_BANKING',
  'WALLET',
  'NEFT',
  'IMPS',
] as const;
export type SupportedPaymentMethod = (typeof SUPPORTED_PAYMENT_METHODS)[number];
export const SIMULATED_CARRIERS = [
  'India Post',
  'Delhivery',
  'Blue Dart',
  'DTDC',
  'Ecom Express',
  'Shadowfax',
] as const;
export type SimulatedCarrier = (typeof SIMULATED_CARRIERS)[number];
export const INDIA_STATE_CODES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;
