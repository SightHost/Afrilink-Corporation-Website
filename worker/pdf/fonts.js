// Plus Jakarta Sans for tax documents (AD-12). wrangler.jsonc `rules` imports
// .ttf files as ArrayBuffer, so the deployed Worker embeds the brand font,
// which also covers names the PDF standard fonts cannot draw. Where the
// bundler has no such rule (the Vitest Workers pool hands back a URL string)
// this is undefined and the renderer uses Helvetica.

import regular from './fonts/PlusJakartaSans-Regular.ttf';
import bold from './fonts/PlusJakartaSans-Bold.ttf';

const isBytes = (v) => v instanceof ArrayBuffer || ArrayBuffer.isView(v);

/** @type {{ regular: ArrayBuffer | Uint8Array, bold: ArrayBuffer | Uint8Array } | undefined} */
export const embeddedFonts = isBytes(regular) && isBytes(bold) ? { regular, bold } : undefined;
