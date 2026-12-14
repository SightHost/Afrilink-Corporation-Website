// @ts-check
import React from 'react';
import { cn } from '../lib/cn.js';

/**
 * A 2px arc in the current text colour (DESIGN.md "Skeleton and spinner").
 * With `label`, it is a polite status for screen readers; without, decorative.
 * @param {{ label?: string, className?: string, size?: 'sm' | 'md' | 'lg' }} props
 */
export function Spinner({ label, className, size = 'sm' }) {
  const sizes = { sm: 'w-4 h-4', md: 'w-6 h-6', lg: 'w-10 h-10' };
  const arc = (
    <span
      aria-hidden="true"
      className={cn('inline-block shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]', sizes[size], className)}
    />
  );
  if (!label) return arc;
  return (
    <span role="status" className="inline-flex items-center gap-2">
      {arc}
      <span className="sr-only">{label}</span>
    </span>
  );
}
