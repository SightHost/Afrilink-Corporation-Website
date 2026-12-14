// @ts-check
// QrCode (EXPERIENCE.md "Domain components", INV-9, AD-17): renders a ticket
// QR as inline SVG. The value is exactly `AFRILINK-TICKET:<ticket uuid>`;
// anything else (a name, an email, a URL) throws, so personal data can never
// end up in a code. The image has a text label for screen readers (INV-14);
// callers print the ticket id under it for manual lookup.
import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import { cn } from '../lib/cn.js';

export const QR_VALUE_RE = /^AFRILINK-TICKET:[0-9a-f-]{36}$/;

/**
 * The QR value for a ticket id (the frozen format, AD-17).
 * @param {string} ticketId
 */
export const ticketQrValue = (ticketId) => `AFRILINK-TICKET:${String(ticketId).toLowerCase()}`;

/**
 * SVG markup for a value. qrcode calls the callback synchronously, so the
 * code is ready on first render (no flash, prints at once). Error correction
 * M as on the existing ticket page; a 4-module quiet zone (DESIGN.md).
 * @param {string} value
 */
function renderSvg(value) {
  let svg = '';
  QRCode.toString(value, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }, (err, out) => {
    if (err) throw err;
    svg = out;
  });
  return svg;
}

/**
 * @param {{ value: string, size?: number, label: string, className?: string }} props
 *   size in CSS pixels on screen; print is at least 40 mm wide
 */
export function QrCode({ value, size = 200, label, className }) {
  if (typeof value !== 'string' || !QR_VALUE_RE.test(value)) {
    throw new Error('QrCode: value must be AFRILINK-TICKET:<ticket uuid> (INV-9)');
  }
  if (!label) throw new Error('QrCode: label is required (INV-14)');
  const svg = useMemo(() => renderSvg(value), [value]);
  return (
    <div
      role="img"
      aria-label={label}
      data-qr-value={value}
      style={{ width: size, height: size }}
      className={cn('bg-surface text-text [&>svg]:h-full [&>svg]:w-full print:!h-[40mm] print:!w-[40mm]', className)}
      // The SVG comes from qrcode for a value checked above: no user markup
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
