// @ts-check
// DocumentLink (EXPERIENCE.md "Document links", "Domain components"): opens a
// stored PDF (tax invoice, credit note, pro-forma) in a new tab, and says what
// it is and how big: "Tax invoice INV-000123 (PDF, 48 kB)".
import React from 'react';
import { FileText } from 'lucide-react';
import { Button } from '../primitives/Button.jsx';

/**
 * Bytes → "812 B", "48 kB", "1,2 MB" (en-ZA decimal comma).
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1000) return `${Math.round(n)} B`;
  if (n < 999_500) return `${Math.round(n / 1000)} kB`;
  return `${(n / 1_000_000).toFixed(1).replace('.', ',')} MB`;
}

/**
 * @param {{ href: string, label: string, sizeBytes?: number | null, fullWidth?: boolean, className?: string }} props
 */
export function DocumentLink({ href, label, sizeBytes, fullWidth = false, className }) {
  const size = sizeBytes ? formatFileSize(sizeBytes) : '';
  return (
    <Button
      variant="outline"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      fullWidth={fullWidth}
      leadingIcon={<FileText aria-hidden="true" className="h-4 w-4 shrink-0" />}
      className={className}
    >
      <span>
        {label} <span className="font-normal text-text-secondary">({size ? `PDF, ${size}` : 'PDF'})</span>
        <span className="sr-only">, opens in a new tab</span>
      </span>
    </Button>
  );
}
