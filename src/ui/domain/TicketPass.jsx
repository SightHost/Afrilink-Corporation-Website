// @ts-check
// TicketPass (EXPERIENCE.md "Domain components", DESIGN.md "Ticket pass"):
// navy header with the event, then date and time in SAST (INV-15), venue,
// ticket type, holder, a StatusPill in words, and the QR with the ticket id
// printed under it. A void ticket shows no QR and says so (INV-6, INV-9).
// `printable` prints black on white with the QR at least 35 mm wide; `action`
// (for example an "Open ticket" button) never prints.
import React from 'react';
import { cn } from '../lib/cn.js';
import { withBase } from '../../lib/paths';
import { formatSastDate, formatSastTime, SAST_LABEL } from '../lib/dates.js';
import { StatusPill } from '../primitives/StatusPill.jsx';
import { QrCode, ticketQrValue } from './QrCode.jsx';

/**
 * A ticket as GET /api/me/tickets returns it.
 * @typedef {object} PassTicket
 * @property {string} id
 * @property {'active' | 'checked_in' | 'void' | 'unassigned'} state
 * @property {string | null} holderName
 * @property {string | null} [checkedInAt]
 * @property {string | null} ticketType
 * @property {{ title: string | null, startsAt: string | null, endsAt?: string | null, venue?: string | null, city?: string | null }} event
 */

/**
 * @param {{ ticket: PassTicket, printable?: boolean, action?: React.ReactNode, headingLevel?: 2 | 3, className?: string }} props
 */
export function TicketPass({ ticket, printable = false, action, headingLevel = 2, className }) {
  const H = /** @type {'h2' | 'h3'} */ (`h${headingLevel}`);
  const ev = ticket.event ?? { title: null, startsAt: null };
  const place = [ev.venue, ev.city].filter(Boolean).join(', ');
  const titleId = `ticket-pass-${ticket.id}`;
  const isVoid = ticket.state === 'void';
  const row = 'flex flex-col gap-0.5 sm:flex-row sm:gap-3';
  const term = 'text-label text-text-muted sm:w-28 sm:shrink-0 print:text-black';
  const value = 'text-body-app text-text print:text-black';

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'overflow-hidden rounded-modal border border-border-subtle bg-surface shadow-card',
        printable && 'print:break-inside-avoid print:rounded-none print:border-black print:shadow-none',
        className
      )}
    >
      <header className={cn('bg-surface-inverse px-6 py-5', printable && 'print:border-b print:border-black print:bg-surface')}>
        {/* The dark-background logo is white: hidden when printed black on white */}
        <img src={withBase('/brand/logo-dark-bg.svg')} alt="Afrilink" className="mb-3 h-7 w-auto print:hidden" />
        <p className={cn('text-caption text-text-accent-on-inverse', printable && 'print:text-black')}>Afrilink event ticket</p>
        <H id={titleId} className={cn('mt-1 text-title text-text-on-inverse', printable && 'print:text-black')}>
          {ev.title ?? 'Afrilink event'}
        </H>
      </header>

      <div className="grid gap-6 px-6 py-5 sm:grid-cols-[1fr_auto]">
        <dl className="space-y-3">
          {ev.startsAt && (
            <div className={row}>
              <dt className={term}>Date</dt>
              <dd className={value}>
                {formatSastDate(ev.startsAt)}, {formatSastTime(ev.startsAt)} {SAST_LABEL}
              </dd>
            </div>
          )}
          {place && (
            <div className={row}>
              <dt className={term}>Venue</dt>
              <dd className={value}>{place}</dd>
            </div>
          )}
          {ticket.ticketType && (
            <div className={row}>
              <dt className={term}>Ticket</dt>
              <dd className={value}>{ticket.ticketType}</dd>
            </div>
          )}
          <div className={row}>
            <dt className={term}>Holder</dt>
            <dd className={value}>{ticket.holderName ?? 'Not named yet'}</dd>
          </div>
          <div className={row}>
            <dt className={term}>Status</dt>
            <dd>
              <StatusPill kind="ticket" state={ticket.state} />
            </dd>
          </div>
        </dl>

        <div className="flex flex-col items-center gap-2 border-t border-dashed border-border pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
          {isVoid ? (
            <p className="max-w-[12rem] text-center text-body-app text-text">This ticket is void.</p>
          ) : (
            <QrCode value={ticketQrValue(ticket.id)} size={176} label={`QR code for ticket ${ticket.id}`} />
          )}
          <p className="text-center">
            <span className="block text-caption text-text-muted print:text-black">Ticket ID</span>
            <span className="break-all font-mono text-body-sm text-text print:text-black">{ticket.id}</span>
          </p>
        </div>
      </div>

      {action && <div className="border-t border-border-subtle px-6 py-4 print:hidden">{action}</div>}
    </article>
  );
}
