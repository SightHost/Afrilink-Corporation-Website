// @ts-check
// OrderSummary (EXPERIENCE.md "Domain components", DESIGN.md "Order
// summary"): line rows with right-aligned tabular amounts, an optional
// discount, a subtle rule, then "VAT included" and the total in title type.
// Prices are VAT-inclusive and there is never a fee row.
import React from 'react';
import { cn } from '../lib/cn.js';
import { formatCents } from '../lib/money.js';
import { Money } from '../primitives/Money.jsx';

/**
 * @typedef {{ label: string, qty: number, unitCents: number, totalCents: number }} OrderLine
 */

/**
 * @param {{
 *   lines: OrderLine[],
 *   discountCents?: number,
 *   vatCents: number,
 *   totalCents: number,
 *   mode: 'checkout' | 'proforma' | 'order' | 'credit_note',
 *   title?: string,
 *   headingLevel?: 2 | 3,
 *   className?: string,
 * }} props
 */
export function OrderSummary({ lines, discountCents, vatCents, totalCents, mode, title = 'Order summary', headingLevel = 2, className }) {
  const H = /** @type {'h2' | 'h3'} */ (`h${headingLevel}`);
  const titleId = React.useId();
  const row = 'flex items-baseline justify-between gap-4';
  return (
    <section aria-labelledby={titleId} data-mode={mode} className={cn('rounded-card border border-border-subtle bg-surface p-6', className)}>
      <H id={titleId} className="text-title-sm text-text">
        {title}
      </H>
      <dl className="mt-4 space-y-3 text-body-app text-text">
        {lines.map((line, i) => (
          <div key={`${line.label}-${i}`} className={row}>
            <dt className="min-w-0">
              {line.qty} × {line.label}
              {line.qty > 1 && <span className="block text-body-sm text-text-muted">{formatCents(line.unitCents)} each</span>}
            </dt>
            <dd className="text-right">
              <Money cents={line.totalCents} />
            </dd>
          </div>
        ))}
        {discountCents ? (
          <div className={row}>
            <dt>Discount</dt>
            <dd className="text-right">
              <Money cents={-Math.abs(discountCents)} />
            </dd>
          </div>
        ) : null}
        <div className={cn(row, 'border-t border-border-subtle pt-3 text-body-sm text-text-secondary')}>
          <dt>VAT included</dt>
          <dd className="text-right">
            <Money cents={vatCents} />
          </dd>
        </div>
        <div className={cn(row, 'items-center')}>
          <dt className="text-title-sm text-text">Total</dt>
          <dd className="text-right">
            <Money cents={totalCents} size="large" />
          </dd>
        </div>
      </dl>
    </section>
  );
}
