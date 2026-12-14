// @ts-check
// Template `delegate-ticket` (AD-14, E02-REQ-26): one email per issued
// ticket, to the delegate named on it. Rendered from the email_outbox data
// snapshot apply_payment writes. Dates in SAST (INV-15).

/**
 * @typedef {object} DelegateTicketData
 * @property {{ first_name: string | null, last_name: string | null }} delegate
 * @property {{ title: string, starts_at: string, venue: string | null, city: string | null }} event
 * @property {{ name: string }} ticket_type
 * @property {{ id: string }} ticket
 * @property {{ id: string }} order
 */

export const key = 'delegate-ticket';

/** @param {unknown} s */
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

/** "Sunday, 14 March 2027 at 09:00 SAST" @param {string} iso */
export function formatSast(iso) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat('en-ZA', { dateStyle: 'full', timeZone: 'Africa/Johannesburg' }).format(d);
  const time = new Intl.DateTimeFormat('en-ZA', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Johannesburg' }).format(d);
  return `${date}, ${time} SAST`;
}

/**
 * @param {DelegateTicketData} data
 * @param {{ siteUrl: string }} options
 * @returns {{ subject: string, html: string, text: string }}
 */
export function render(data, { siteUrl }) {
  const { delegate, event, ticket_type: ticketType, ticket, order } = data;
  const site = siteUrl.replace(/\/$/, '');
  const link = `${site}/events/ticket/?id=${encodeURIComponent(ticket.id)}`;
  const name = [delegate?.first_name, delegate?.last_name].filter(Boolean).join(' ');
  const when = formatSast(event.starts_at);
  const where = [event.venue, event.city].filter(Boolean).join(', ');

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#040922">
    <div style="background:#040922;padding:24px;border-radius:8px 8px 0 0">
      <img src="${site}/brand/logo-dark-bg@2x.png" width="160" alt="Afrilink Corporation" style="display:block;width:160px;height:auto;margin:0 0 12px -6px;border:0">
      <div style="color:#FFD177;font-size:13px;font-weight:600">AFRILINK EVENTS</div>
      <div style="color:#fff;font-size:22px;font-weight:600;margin-top:6px">Your ticket is ready</div>
    </div>
    <div style="border:1px solid #EDEDED;border-top:0;padding:24px;border-radius:0 0 8px 8px">
      <p>Hi ${esc(delegate?.first_name || name || 'there')},</p>
      <p>You have a ticket for:</p>
      <p style="font-size:18px;font-weight:600;margin:0">${esc(event.title)}</p>
      <p style="color:#2B3044;margin:4px 0 16px">${esc(when)}${where ? `<br>${esc(where)}` : ''}</p>
      <p style="margin:0 0 16px"><strong>${esc(ticketType.name)}</strong>${name ? ` — ${esc(name)}` : ''}</p>
      <p><a href="${link}" style="display:inline-block;background:#F37121;color:#040922;font-weight:600;padding:12px 24px;border-radius:9999px;text-decoration:none">View your ticket and QR code</a></p>
      <p style="margin-top:20px">Show the QR code at the entrance, on your phone or printed.</p>
      <p style="color:#5A5E6E;font-size:12px">Ticket ${esc(ticket.id)} · Order ${esc(order.id)}</p>
    </div>
  </div>`;

  const text = [
    `Hi ${delegate?.first_name || name || 'there'},`,
    '',
    `You have a ticket for ${event.title}.`,
    when + (where ? `, ${where}` : ''),
    `${ticketType.name}${name ? ` — ${name}` : ''}`,
    '',
    `View your ticket and QR code: ${link}`,
    '',
    `Ticket ${ticket.id} · Order ${order.id}`,
  ].join('\n');

  return { subject: `Your ticket for ${event.title}`, html, text };
}
