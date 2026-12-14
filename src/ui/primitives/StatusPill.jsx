// @ts-check
// StatusPill (EXPERIENCE.md "Badge / StatusPill"): the one place a domain
// state gets its words and tone. The words are always shown, with a dot, so
// state is never colour alone (INV-14). Kinds arrive with their epics; E01
// brings `ticket`; E02 brings `ticketType` and `order`.
import React from 'react';
import { Badge } from './Badge.jsx';

/** @type {Record<string, Record<string, [import('./Badge.jsx').BadgeTone, string]>>} */
export const STATUS_PILL_STATES = {
  ticket: {
    active: ['success', 'Valid'],
    checked_in: ['info', 'Checked in'],
    void: ['neutral', 'Void'],
    unassigned: ['warning', 'Needs a name'],
  },
  ticketType: {
    on_sale: ['success', 'On sale'],
    early_bird: ['brand', 'Early-bird'],
    few_left: ['warning', 'Few left'],
    sold_out: ['neutral', 'Sold out'],
    sales_closed: ['neutral', 'Sales closed'],
    not_yet: ['info', 'Not yet on sale'],
  },
  order: {
    pending: ['warning', 'Pending'],
    paid: ['success', 'Paid'],
    expired: ['neutral', 'Expired'],
    failed: ['neutral', 'Not completed'],
  },
};

/**
 * @param {{ kind: keyof typeof STATUS_PILL_STATES, state: string, className?: string }} props
 */
export function StatusPill({ kind, state, className }) {
  const entry = STATUS_PILL_STATES[kind]?.[state];
  if (!entry) throw new Error(`StatusPill: unknown ${String(kind)} state "${state}"`);
  const [tone, words] = entry;
  return (
    <Badge tone={tone} dot className={className}>
      {words}
    </Badge>
  );
}
