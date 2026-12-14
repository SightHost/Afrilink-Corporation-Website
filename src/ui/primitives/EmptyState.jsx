// @ts-check
// Empty state (DESIGN.md "Empty and error states"): a centred muted icon,
// a heading, body text and one action.
import React from 'react';
import { cn } from '../lib/cn.js';

/**
 * @param {{ icon?: React.ComponentType<any>, title: React.ReactNode, body?: React.ReactNode, action?: React.ReactNode, headingLevel?: 2 | 3 | 4, className?: string }} props
 */
export function EmptyState({ icon: Icon, title, body, action, headingLevel = 2, className }) {
  const H = /** @type {'h2' | 'h3' | 'h4'} */ (`h${headingLevel}`);
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {Icon && <Icon aria-hidden="true" className="mb-4 h-12 w-12 text-text-muted" />}
      <H className="text-title-sm text-text">{title}</H>
      {body && <p className="mt-2 max-w-md text-body-app text-text-muted">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
