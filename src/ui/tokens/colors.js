// @ts-check
// Colour tokens from DESIGN.md (ux-system-conference-portal). Raw brand values
// are unchanged from tailwind.config.js `afrilink.*`; the added raw shades each
// close a measured contrast gap. Components reference the semantic roles only.

/** Raw palette (DESIGN.md `colors`, raw brand plus added shades). */
export const raw = {
  orange: '#F37121',
  'orange-hover': '#F27304',
  'orange-soft': '#F29257',
  navy: '#040922',
  'fg-80': '#2B3044',
  'fg-60': '#5A5E6E',
  gold: '#FFD177',
  butter: '#FFE9B3',
  cream: '#F9EFE0',
  grey: '#D1D1D1',
  'grey-light': '#EDEDED',
  ink: '#161616',
  white: '#FFFFFF',
  'orange-strong': '#A84A0E',
  'orange-tint': '#FDE8D9',
  'grey-strong': '#8A8D99',
  'neutral-tint': '#F4F4F5',
  'green-dark': '#166534',
  'green-tint': '#DCFCE7',
  'amber-dark': '#92400E',
  'amber-tint': '#FEF3C7',
  'amber-fill': '#FBBF24',
  'red-dark': '#991B1B',
  'red-tint': '#FEE2E2',
  'blue-dark': '#1E40AF',
  'blue-tint': '#DBEAFE',
};

/** Semantic roles (DESIGN.md `colors`, semantic section). */
export const semantic = {
  surface: raw.white,
  'surface-muted': raw.cream,
  'surface-highlight': raw.butter,
  'surface-inverse': raw.navy,
  'surface-scan': raw.ink,
  text: raw.navy,
  'text-secondary': raw['fg-80'],
  'text-muted': raw['fg-60'],
  'text-on-inverse': raw.white,
  'text-accent-on-inverse': raw.gold,
  'text-link': raw['orange-strong'],
  'action-primary': raw.orange,
  'action-primary-hover': raw['orange-hover'],
  'on-action-primary': raw.navy,
  'action-secondary': raw.navy,
  'on-action-secondary': raw.white,
  'action-danger': raw['red-dark'],
  'on-action-danger': raw.white,
  border: raw.grey,
  'border-subtle': raw['grey-light'],
  'border-input': raw['grey-strong'],
  'border-selected': raw.orange,
  'focus-ring': raw.navy,
  'focus-ring-inverse': raw.gold,
  'focus-halo': raw.gold,
  overlay: raw.navy,
  'disabled-bg': raw['neutral-tint'],
  'disabled-fg': raw['fg-60'],
  'status-success-fg': raw['green-dark'],
  'status-success-bg': raw['green-tint'],
  'status-warning-fg': raw['amber-dark'],
  'status-warning-bg': raw['amber-tint'],
  'status-danger-fg': raw['red-dark'],
  'status-danger-bg': raw['red-tint'],
  'status-info-fg': raw['blue-dark'],
  'status-info-bg': raw['blue-tint'],
  'status-neutral-fg': raw['fg-60'],
  'status-neutral-bg': raw['neutral-tint'],
  'status-brand-fg': raw.navy,
  'status-brand-bg': raw['orange-tint'],
  'checkin-admit': raw['green-dark'],
  'checkin-refuse': raw['red-dark'],
  'checkin-attention': raw['amber-fill'],
};

/**
 * Hex for a Tailwind colour name produced by the preset (`action-primary`,
 * `afrilink-orange-strong`, `white`), or undefined.
 * @param {string} name
 * @returns {string | undefined}
 */
export function hexFor(name) {
  if (name in semantic) return semantic[/** @type {keyof typeof semantic} */ (name)];
  if (name === 'white') return raw.white;
  if (name.startsWith('afrilink-')) {
    const key = name.slice('afrilink-'.length);
    if (key === 'fg') return raw.navy;
    if (key === 'surface') return raw.white;
    if (key in raw) return raw[/** @type {keyof typeof raw} */ (key)];
  }
  return undefined;
}

/**
 * WCAG 2.x contrast ratio between two hex colours.
 * @param {string} a
 * @param {string} b
 */
export function contrastRatio(a, b) {
  const lum = (/** @type {string} */ hex) => {
    const n = hex.replace('#', '');
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const c = parseInt(n.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
