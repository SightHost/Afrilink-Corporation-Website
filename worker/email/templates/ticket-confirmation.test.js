// Golden test (F0-REQ-11): the outbox template renders the same recipient,
// subject and HTML as the frozen pre-outbox sender in worker/test/legacy-email.js.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendTicketEmail } from '../../test/legacy-email.js';
import { render } from './ticket-confirmation.js';
import { getTemplate, templates } from './index.js';

afterEach(() => vi.unstubAllGlobals());

const SITE_URL = 'https://afrilinkcorp.test/';

/** Run the legacy sender with fetch captured, and return the Resend body it posted. */
async function legacyEmail({ order, event, ticketType, tickets }) {
  /** @type {any} */
  let sent;
  vi.stubGlobal('fetch', async (_url, init) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'x' }), { status: 200 });
  });
  await sendTicketEmail({ RESEND_API_KEY: 're_test', SITE_URL, EVENTS_FROM_EMAIL: 'Events <e@test>' }, { order, event, ticketType, tickets });
  return sent;
}

/** The outbox data snapshot complete_order writes for the same order. */
const snapshot = ({ order, event, ticketType, tickets }) => ({
  order: { id: order.id, buyer_name: order.buyer_name, quantity: order.quantity, amount_cents: order.amount_cents },
  event: { title: event.title, starts_at: event.starts_at, venue: event.venue, city: event.city },
  ticket_type: { name: ticketType.name },
  tickets: tickets.map((t) => ({ id: t.id })),
});

const cases = [
  [
    'two tickets, venue and city',
    {
      order: { id: '11111111-1111-4111-8111-111111111111', buyer_name: 'Thandi Nkosi', buyer_email: 'thandi@example.com', quantity: 2, amount_cents: 70000 },
      event: { title: 'Tech Summit', starts_at: '2027-03-14T07:00:00+00:00', venue: 'Hall A', city: 'Johannesburg' },
      ticketType: { name: 'General' },
      tickets: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001' }, { id: 'aaaaaaaa-0000-4000-8000-000000000002' }],
    },
  ],
  [
    'HTML-special characters, no venue, odd cents',
    {
      order: { id: '22222222-2222-4222-8222-222222222222', buyer_name: `O'Brien <b>&"Co"`, buyer_email: 'ob@example.com', quantity: 1, amount_cents: 12345 },
      event: { title: 'R&D <Summit> "2027"', starts_at: '2027-12-31T21:59:00Z', venue: null, city: 'Cape Town' },
      ticketType: { name: 'VIP & Friends' },
      tickets: [{ id: 'aaaaaaaa-0000-4000-8000-000000000003' }],
    },
  ],
  [
    'no venue and no city',
    {
      order: { id: '33333333-3333-4333-8333-333333333333', buyer_name: 'Jo', buyer_email: 'jo@example.com', quantity: 3, amount_cents: 150000 },
      event: { title: 'Gala', starts_at: '2027-06-01T16:30:00.000Z', venue: null, city: null },
      ticketType: { name: 'Table seat' },
      tickets: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }],
    },
  ],
];

describe('ticket-confirmation template (F0-REQ-11)', () => {
  it.each(cases)('matches the legacy email byte for byte: %s', async (_label, input) => {
    const legacy = await legacyEmail(input);
    const { subject, html } = render(snapshot(input), { siteUrl: SITE_URL });
    expect(subject).toBe(legacy.subject);
    expect(html).toBe(legacy.html);
    expect(legacy.to).toEqual([input.order.buyer_email]);
  });

  it('works with a site URL without a trailing slash', async () => {
    const [, input] = cases[0];
    const legacy = await legacyEmail(input);
    expect(render(snapshot(input), { siteUrl: 'https://afrilinkcorp.test' }).html).toBe(legacy.html);
  });

  it('is registered under its outbox template key', () => {
    expect(getTemplate('ticket-confirmation')).toBe(templates['ticket-confirmation']);
    expect(getTemplate('ticket-confirmation').render).toBe(render);
    expect(getTemplate('no-such-template')).toBeNull();
    expect(getTemplate('constructor')).toBeNull();
  });
});
