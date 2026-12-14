// Money formatting (EXPERIENCE.md "Voice and tone"): en-ZA ZAR, plain spaces, U+2212 minus.
import { describe, expect, it } from 'vitest';
import { formatCents, vatFromGross } from '../index.js';
import { formatSastDateTime } from './dates.js';

describe('formatCents', () => {
  it.each([
    [700000, 'R 7 000,00'],
    [91304, 'R 913,04'],
    [0, 'R 0,00'],
    [-45000, '\u2212R 450,00'],
    [123456789, 'R 1 234 567,89'],
    [5, 'R 0,05'],
  ])('%i → %s', (cents, expected) => {
    expect(formatCents(cents)).toBe(expected);
  });

  it('uses only plain spaces', () => {
    expect(formatCents(700000)).not.toMatch(/[\u00A0\u202F]/);
  });
});

describe('vatFromGross', () => {
  it('extracts 15% VAT from a VAT-inclusive amount', () => {
    expect(vatFromGross(700000, 1500)).toBe(91304);
    expect(vatFromGross(0, 1500)).toBe(0);
  });
});

describe('formatSastDateTime', () => {
  it('shows the SAST wall time with the label, whatever the device zone', () => {
    expect(formatSastDateTime('2027-01-31T21:59:00Z')).toBe('31 Jan 2027, 23:59 SAST');
  });
});
