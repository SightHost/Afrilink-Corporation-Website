// @ts-check
// TicketTypeOption (EXPERIENCE.md "Domain components", DESIGN.md "Radio
// card"): one ticket type as a radio card inside the src/ui RadioGroup.
// Selected: orange border and orange-tint fill plus the filled dot. Sold out,
// sales closed and not yet on sale are disabled, keep full-contrast text (no
// opacity fade) and say why in a StatusPill; sold out strikes the price.
import React from 'react';
import { cn } from '../lib/cn.js';
import { formatSastDateTime } from '../lib/dates.js';
import { Radio } from '../primitives/Field.jsx';
import { Money } from '../primitives/Money.jsx';
import { StatusPill } from '../primitives/StatusPill.jsx';

/** @typedef {'on_sale' | 'early_bird' | 'few_left' | 'sold_out' | 'sales_closed' | 'not_yet'} TicketTypeState */

const DISABLED_STATES = new Set(['sold_out', 'sales_closed', 'not_yet']);

/**
 * @param {{
 *   ticketType: { id: string | number, name: string, description?: string | null, currentPriceCents: number, priceCents?: number | null, earlyBirdPriceCents?: number | null },
 *   state: TicketTypeState,
 *   remaining?: number | null,
 *   earlyBirdEndsAt?: string | null,
 *   className?: string,
 * }} props
 */
export function TicketTypeOption({ ticketType, state, remaining, earlyBirdEndsAt, className }) {
  const isDisabled = DISABLED_STATES.has(state);
  const isSoldOut = state === 'sold_out';
  const showFullPrice = state === 'early_bird' && ticketType.priceCents != null && ticketType.priceCents > ticketType.currentPriceCents;
  return (
    <Radio
      value={String(ticketType.id)}
      isDisabled={isDisabled}
      showDot
      className={cn(
        'rounded-card border-2 border-border bg-surface p-4 text-text transition-colors',
        'data-[selected]:border-border-selected data-[selected]:bg-afrilink-orange-tint',
        'data-[hovered]:border-border-input data-[selected]:data-[hovered]:border-border-selected',
        'data-[disabled]:bg-disabled-bg data-[disabled]:data-[hovered]:border-border',
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-title-sm text-text">{ticketType.name}</span>
          <StatusPill kind="ticketType" state={state} />
        </span>
        {ticketType.description && <span className="text-body-sm text-text-secondary">{ticketType.description}</span>}
        <span className="flex flex-wrap items-baseline gap-2 text-body-app text-text">
          {isSoldOut ? (
            <s>
              <Money cents={ticketType.currentPriceCents} />
            </s>
          ) : (
            <Money cents={ticketType.currentPriceCents} className="font-semibold" />
          )}
          {showFullPrice && (
            <s className="text-body-sm text-text-muted">
              <span className="sr-only">Full price </span>
              <Money cents={/** @type {number} */ (ticketType.priceCents)} />
            </s>
          )}
        </span>
        {state === 'few_left' && remaining != null && <span className="text-body-sm font-semibold text-text-link">Only {remaining} left</span>}
        {state === 'early_bird' && earlyBirdEndsAt && <span className="text-body-sm text-text-muted">Early-bird ends {formatSastDateTime(earlyBirdEndsAt)}</span>}
      </span>
    </Radio>
  );
}
