import { Lead } from '../types/index.js';

/** Default country code used when a local number is detected (Pakistan). */
const DEFAULT_CC = '92';

/**
 * Normalize a phone number to E.164 (e.g. +923001234567).
 * Returns undefined when the number cannot be trusted.
 */
export function normalizePhone(raw?: string, countryCode = DEFAULT_CC): string | undefined {
  if (!raw) return undefined;
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (!digits) return undefined;

  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);

  // Local Pakistani format: 03001234567 -> 923001234567
  if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 11) {
    digits = countryCode + digits.slice(1);
  } else if (digits.length === 10 && digits.startsWith('3')) {
    digits = countryCode + digits;
  }

  if (digits.length < 10 || digits.length > 15) return undefined;
  return '+' + digits;
}

/** WhatsApp only accepts digits, no plus sign. */
export function whatsappNumber(lead: Lead): string | undefined {
  const e164 = lead.phoneE164 || normalizePhone(lead.phone);
  return e164 ? e164.replace(/\D/g, '') : undefined;
}

export function samePhone(a?: string, b?: string): boolean {
  const pa = normalizePhone(a);
  const pb = normalizePhone(b);
  return Boolean(pa && pb && pa === pb);
}
