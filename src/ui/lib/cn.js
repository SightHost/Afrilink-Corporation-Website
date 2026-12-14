// @ts-check
// Class merge for src/ui: clsx for conditionals, tailwind-merge so a caller's
// `className` wins over a component default of the same group. tailwind-merge
// is told about the custom font sizes, shadows and radii in tailwind.config.js
// and the token preset, otherwise it would read `text-label` as a colour and
// drop it next to `text-afrilink-fg`.
import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['h1', 'h2', 'h3', 'h4', 'lead', 'body', 'label', 'title-lg', 'title', 'title-sm', 'body-app', 'body-sm', 'caption'] }],
      shadow: [{ shadow: ['card', 'card-hover'] }],
      rounded: [{ rounded: ['form', 'card', 'modal'] }],
    },
  },
});

/**
 * @param {...import('clsx').ClassValue} inputs
 * @returns {string}
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
