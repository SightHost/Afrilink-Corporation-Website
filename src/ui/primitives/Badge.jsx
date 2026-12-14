// @ts-check
// Badge / status pill (DESIGN.md `badge-*`): tint background, dark text,
// each pair at 4.5:1 or more; an optional dot so state is never colour alone.
import React from 'react';
import { cn } from '../lib/cn.js';

export const badgeTones = {
  success: 'bg-status-success-bg text-status-success-fg',
  warning: 'bg-status-warning-bg text-status-warning-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg',
  info: 'bg-status-info-bg text-status-info-fg',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg',
  brand: 'bg-status-brand-bg text-status-brand-fg',
};

/** @typedef {keyof typeof badgeTones} BadgeTone */

/**
 * @param {{ tone?: BadgeTone, dot?: boolean, className?: string, children?: React.ReactNode } & Record<string, any>} props
 */
export function Badge({ tone = 'neutral', dot = false, className, children, ...rest }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption', badgeTones[tone], className)} {...rest}>
      {dot && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-current" />}
      {children}
    </span>
  );
}
