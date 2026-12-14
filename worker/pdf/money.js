// Money helpers for tax documents (AD-13: integer ZAR cents, VAT-inclusive prices).
// SPIKE CODE (S3): not yet wired into the Worker.

/** VAT contained in a VAT-inclusive amount: round(gross × rate / (10000 + rate)). */
export function vatFromGross(grossCents, rateBp) {
  if (!Number.isInteger(grossCents) || !Number.isInteger(rateBp)) {
    throw new TypeError('vatFromGross needs integer cents and basis points');
  }
  return Math.round((grossCents * rateBp) / (10000 + rateBp));
}

/**
 * Format cents as `R 1 234.50` (spine convention). Built by hand rather than
 * with Intl: en-ZA uses a comma decimal and U+00A0/U+202F group separators,
 * and U+202F is not in WinAnsi, so standard PDF fonts cannot draw it.
 */
export function formatCents(cents) {
  if (!Number.isInteger(cents)) throw new TypeError('formatCents needs integer cents');
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const rands = Math.floor(abs / 100).toString();
  const grouped = rands.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const c = (abs % 100).toString().padStart(2, '0');
  return `${sign}R ${grouped}.${c}`;
}

/** `14 December 2026`, fixed to SAST so the issue date never depends on the render host. */
export function formatDate(iso) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date(iso));
}
