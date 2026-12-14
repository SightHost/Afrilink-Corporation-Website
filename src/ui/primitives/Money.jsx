// @ts-check
// Money (EXPERIENCE.md "Domain components"): en-ZA ZAR with cents in tabular
// figures, "R 4 500,00"; a negative amount shows "−R 450,00". `large` uses the
// title type for totals (DESIGN.md "Order summary").
import React from 'react';
import { cn } from '../lib/cn.js';
import { formatCents } from '../lib/money.js';

/**
 * @param {{ cents: number, size?: 'default' | 'large', className?: string }} props
 */
export function Money({ cents, size = 'default', className }) {
  return <span className={cn('tabular-nums whitespace-nowrap', size === 'large' && 'text-title text-text', className)}>{formatCents(cents)}</span>;
}
