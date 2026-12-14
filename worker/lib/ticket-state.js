// @ts-check
// Ticket type sale state (E02-REQ-02, E02-REQ-03), shared by GET /api/events
// (routes/public.js) and the demo data (worker/demo/store.js).

/** "Few left" at or below this many seats (EXPERIENCE.md TicketTypeOption). */
export const FEW_LEFT = 20;

/**
 * Sale state of a ticket type at `now` (E02-REQ-02, E02-REQ-03).
 * @param {{ sales_start_at: string | null, sales_end_at: string | null, early_bird_price_cents: number | null, early_bird_ends_at: string | null }} t
 * @param {string} eventStartsAt
 * @param {number} remaining seats available now
 * @param {number} now ms
 * @returns {'not_yet' | 'sales_closed' | 'sold_out' | 'early_bird' | 'few_left' | 'on_sale'}
 */
export function ticketTypeState(t, eventStartsAt, remaining, now) {
  if (t.sales_start_at && now < Date.parse(t.sales_start_at)) return 'not_yet';
  if (now >= Date.parse(t.sales_end_at || eventStartsAt)) return 'sales_closed';
  if (remaining <= 0) return 'sold_out';
  if (t.early_bird_price_cents != null && t.early_bird_ends_at && now < Date.parse(t.early_bird_ends_at)) return 'early_bird';
  if (remaining <= FEW_LEFT) return 'few_left';
  return 'on_sale';
}
