// F0-REQ-16, INV-14: every text/fill pair the library can render meets WCAG
// AA (4.5:1). axe's colour-contrast rule needs layout and real CSS, which
// jsdom lacks, so this test reads the token classes each exported variant
// uses (`bg-*` and `text-*`), looks their hex up in colors.js and computes
// the ratio.
import { describe, expect, it } from 'vitest';
import { alertTones, badgeTones, buttonVariants, buttonVariantSurfaces } from '../index.js';
import { contrastRatio, hexFor, raw, semantic } from './colors.js';

/**
 * The colour token behind the first unprefixed `bg-*` / `text-*` class.
 * @param {string} classes
 * @param {'bg' | 'text'} kind
 */
function token(classes, kind) {
  for (const cls of classes.split(/\s+/)) {
    if (cls.includes(':') || !cls.startsWith(`${kind}-`)) continue;
    const name = cls.slice(kind.length + 1);
    if (hexFor(name)) return name;
  }
  return undefined;
}

/** @param {Record<string, string>} map @param {Record<string, string>} [surfaces] */
function pairs(map, surfaces = {}) {
  return Object.entries(map)
    .filter(([name]) => name !== 'plain')
    .map(([name, classes]) => {
      const fg = token(classes, 'text');
      const bg = token(classes, 'bg') ?? surfaces[name];
      return [name, fg, bg];
    });
}

describe('token contrast (WCAG 2.2 AA, 4.5:1)', () => {
  it('names a text and fill token for every button variant except plain', () => {
    for (const [name, fg, bg] of pairs(buttonVariants, buttonVariantSurfaces)) {
      expect(fg, `${name} text token`).toBeDefined();
      expect(bg, `${name} fill token`).toBeDefined();
    }
  });

  it.each(pairs(buttonVariants, buttonVariantSurfaces))('Button %s: %s on %s', (_name, fg, bg) => {
    expect(contrastRatio(hexFor(fg), hexFor(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('primary and glass-orange buttons put a navy label on Afrilink orange (6.74:1)', () => {
    expect(token(buttonVariants.primary, 'text')).toBe('on-action-primary');
    expect(token(buttonVariants.primary, 'bg')).toBe('action-primary');
    expect(semantic['on-action-primary']).toBe('#040922');
    expect(semantic['action-primary']).toBe('#F37121');
    expect(token(buttonVariants['glass-orange'], 'text')).toBe('on-action-primary');
    expect(contrastRatio('#040922', '#F37121')).toBeCloseTo(6.74, 2);
  });

  it.each(pairs(badgeTones))('Badge %s: %s on %s', (_name, fg, bg) => {
    expect(contrastRatio(hexFor(fg), hexFor(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(pairs(alertTones))('Alert %s: %s on %s', (_name, fg, bg) => {
    expect(contrastRatio(hexFor(fg), hexFor(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['text-link', 'surface'],
    ['text-link', 'surface-muted'],
    ['text-link', 'surface-highlight'],
    ['afrilink-orange-strong', 'surface'],
    ['afrilink-orange-strong', 'afrilink-cream'],
    ['text', 'surface'],
    ['text-secondary', 'surface'],
    ['text-muted', 'surface'],
    ['text-muted', 'surface-muted'],
    ['text-on-inverse', 'surface-inverse'],
    ['text-accent-on-inverse', 'surface-inverse'],
    ['disabled-fg', 'disabled-bg'],
    ['status-danger-fg', 'surface'],
  ])('%s on %s', (fg, bg) => {
    expect(contrastRatio(hexFor(fg), hexFor(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('link text is #A84A0E (orange-strong), not brand orange', () => {
    expect(semantic['text-link']).toBe('#A84A0E');
    expect(raw['orange-strong']).toBe('#A84A0E');
    expect(contrastRatio(raw.orange, raw.white)).toBeLessThan(4.5); // why it is banned for text
  });

  it('the input outline meets the 3:1 non-text rule', () => {
    expect(contrastRatio(semantic['border-input'], semantic.surface)).toBeGreaterThanOrEqual(3);
  });
});
