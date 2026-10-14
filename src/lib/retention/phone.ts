/** Phone numbers and wa.me links. India is the default country, matching the launch segment. */

const DEFAULT_COUNTRY_CODE = "91";

/**
 * Normalises a phone number to digits with a country code, or returns null when it cannot be a
 * mobile number. Accepts "+91 98765 43210", "098765-43210", "9876543210" and "919876543210".
 * A bare 10-digit number gets the default country code; other lengths must already carry one.
 */
export function normalizePhone(input: string, defaultCountryCode = DEFAULT_COUNTRY_CODE): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith("+") || raw.startsWith("00");
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (!hasPlus && digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!hasPlus && digits.length === 10) digits = defaultCountryCode + digits;
  // E.164 allows 8-15 digits including the country code.
  if (digits.length < 11 || digits.length > 15) return null;
  if (digits.startsWith("0")) return null;
  // Indian mobile numbers start with 6-9; landlines cannot receive WhatsApp.
  if (digits.startsWith("91") && digits.length === 12 && !/^[6-9]/.test(digits.slice(2))) return null;
  return digits;
}

/** Click-to-chat link: opens WhatsApp with the message ready to send. */
export function whatsappUrl(phone: string, message: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/** "+91 98765 43210" for display. Falls back to "+digits" for other countries. */
export function formatPhone(phone: string): string {
  if (phone.startsWith("91") && phone.length === 12) return `+91 ${phone.slice(2, 7)} ${phone.slice(7)}`;
  return `+${phone}`;
}
