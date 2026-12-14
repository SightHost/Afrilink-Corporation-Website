// @ts-check
// My Tickets (E01-REQ-15, INV-9, INV-14): every live ticket the person holds
// or bought, each as a TicketPass with its QR and an "Open ticket" link.
// Offline, the last saved copy shows under an Alert; with no saved copy, an
// error with a retry. Built only from src/ui (INV-13).
import React from 'react';
import { Ticket } from 'lucide-react';
import { Alert, Button, EmptyState, Spinner, TicketPass } from '../../ui/index.js';
import { withBase } from '../../lib/paths';
import { useMyTickets } from './useMyTickets.js';
import { NO_TICKETS_BODY, NO_TICKETS_TITLE, OFFLINE_COPY } from './copy.js';

export default function MyTickets() {
  const state = useMyTickets();

  if (state.status === 'loading') return <Spinner label="Loading your tickets" />;
  if (state.status === 'error') {
    return (
      <Alert
        tone="danger"
        title="We couldn't load your tickets."
        action={
          <Button variant="outline" size="sm" onPress={state.retry}>
            Try again
          </Button>
        }
      >
        {state.offline
          ? "You're offline, and there is no saved copy of your tickets on this device. Connect, then try again."
          : 'Something went wrong on our side. Try again in a moment.'}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {state.offline && <Alert tone="warning">{OFFLINE_COPY}</Alert>}
      {state.tickets.length === 0 ? (
        <EmptyState icon={Ticket} title={NO_TICKETS_TITLE} body={NO_TICKETS_BODY} className="rounded-card border border-border-subtle bg-surface" />
      ) : (
        <ul className="space-y-6" aria-label="Your tickets">
          {state.tickets.map((t) => (
            <li key={t.id}>
              <TicketPass
                ticket={t}
                action={
                  <Button variant="secondary" href={withBase(`/account/tickets/${t.id}`)} aria-label={`Open ticket for ${t.event?.title ?? 'this event'} (${t.id})`}>
                    Open ticket
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
