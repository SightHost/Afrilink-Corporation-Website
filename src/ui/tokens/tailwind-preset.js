// @ts-check
// Tailwind preset for the DESIGN.md tokens. tailwind.config.js lists it in
// `presets`, so `bg-action-primary`, `text-on-action-primary`,
// `border-border-input`, `ring-focus-ring` and the application type ramp are
// available everywhere. The existing `afrilink.*` brand colours stay in
// tailwind.config.js; this preset adds `afrilink.orange-strong` and the other
// text-safe shades next to them.
import { raw, semantic } from './colors.js';

/** @type {Partial<import('tailwindcss').Config>} */
const preset = {
  theme: {
    extend: {
      colors: {
        ...semantic,
        afrilink: {
          'orange-strong': raw['orange-strong'],
          'orange-tint': raw['orange-tint'],
          'grey-strong': raw['grey-strong'],
          'neutral-tint': raw['neutral-tint'],
        },
      },
      fontSize: {
        'title-lg': ['28px', { lineHeight: '1.25', fontWeight: '600' }],
        title: ['22px', { lineHeight: '1.3', fontWeight: '600' }],
        'title-sm': ['18px', { lineHeight: '1.4', fontWeight: '600' }],
        'body-app': ['16px', { lineHeight: '1.6', fontWeight: '500' }],
        'body-sm': ['14px', { lineHeight: '1.5', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '1.4', fontWeight: '600' }],
      },
      borderRadius: {
        card: '12px',
        modal: '16px',
      },
      spacing: {
        // DESIGN.md spacing.admin-sidebar: the portal and console sidebar width
        'admin-sidebar': '256px',
        'control-sm': '36px',
        'control-md': '44px',
        'control-lg': '52px',
      },
      minHeight: {
        'control-sm': '36px',
        'control-md': '44px',
        'control-lg': '52px',
      },
    },
  },
};

export default preset;
