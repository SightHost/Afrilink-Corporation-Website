// @ts-check
// Money for src/ui (EXPERIENCE.md "Voice and tone"): always en-ZA ZAR with
// cents, e.g. "R 4 500,00". Amounts cross the component boundary as integer
// cents. ICU emits no-break spaces (U+00A0, sometimes U+202F) and an ASCII
// hyphen for negatives; both are normalised so the output is stable across
// runtimes: plain spaces, and a true minus sign (U+2212) before the R.

const zar = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });

/**
 * Integer cents → "R 7 000,00"; negative → "−R 450,00".
 * @param {number} cents
 * @returns {string}
 */
export function formatCents(cents) {
  const value = Number(cents) || 0;
  const negative = value < 0;
  const body = zar
    .format(Math.abs(value) / 100)
    .replace(/[\s\u00A0\u202F\u2007\u2009]+/g, ' ')
    .replace(/^[-\u2212]\s?/, '')
    .trim();
  return negative ? `\u2212${body}` : body;
}

/**
 * The VAT part of a VAT-inclusive amount. `rateBp` is the rate in basis
 * points (15% = 1500). Display helper only; the server computes the VAT that
 * goes on documents.
 * @param {number} grossCents
 * @param {number} rateBp
 * @returns {number}
 */
export function vatFromGross(grossCents, rateBp) {
  return Math.round((grossCents * rateBp) / (10000 + rateBp));
}
