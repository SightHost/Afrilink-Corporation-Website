// @ts-check
// /account/tickets/:id (E01-REQ-15, E01-REQ-16): one ticket as a printable
// pass. 403 → "This ticket isn't on your account." with a way back; offline →
// the ticket from the saved copy, if there is one.
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Alert, Button, Spinner, TicketPass } from '../../ui/index.js';
import { apiFetch, ApiError } from '../../lib/api/client.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { withBase } from '../../lib/paths';
import { loadTickets } from './ticketCache.js';
import { NOT_ON_ACCOUNT_COPY, OFFLINE_COPY } from './copy.js';

/**
 * @typedef {{ status: 'loading' }
 *   | { status: 'ready', ticket: any, offline: boolean }
 *   | { status: 'forbidden' } | { status: 'not-found' }
 *   | { status: 'error', offline: boolean }} DetailState
 */

/** @param {{ id: string }} props */
export default function TicketDetail({ id }) {
  const auth = useAuth();
  const userId = auth.me?.user.id ?? null;
  const [state, setState] = useState(/** @type {DetailState} */ ({ status: 'loading' }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    setState({ status: 'loading' });
    apiFetch(`/api/me/tickets/${encodeURIComponent(id)}`, {}, { getAccessToken: auth.getAccessToken })
      .then((body) => {
        if (live) setState({ status: 'ready', ticket: body.ticket, offline: false });
      })
      .catch((err) => {
        if (!live) return;
        if (err instanceof ApiError && err.status === 403) return setState({ status: 'forbidden' });
        if (err instanceof ApiError && err.status === 404) return setState({ status: 'not-found' });
        const offline = err instanceof ApiError && err.code === 'NETWORK';
        const saved = offline ? loadTickets(userId)?.tickets.find((t) => t.id === id) : null;
        setState(saved ? { status: 'ready', ticket: saved, offline: true } : { status: 'error', offline });
      });
    return () => {
      live = false;
    };
  }, [id, userId, auth.getAccessToken, attempt]);

  const back = (
    <Button variant="outline" href={withBase('/account/')} leadingIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}>
      Back to my tickets
    </Button>
  );

  if (state.status === 'loading') return <Spinner label="Loading your ticket" />;
  if (state.status === 'forbidden' || state.status === 'not-found') {
    return (
      <div className="space-y-4">
        <p className="text-body-app text-text">{state.status === 'forbidden' ? NOT_ON_ACCOUNT_COPY : "We couldn't find that ticket."}</p>
        {back}
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-4">
        <Alert
          tone="danger"
          title="We couldn't load this ticket."
          action={
            <Button variant="outline" size="sm" onPress={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          {state.offline ? "You're offline, and this ticket isn't saved on this device." : 'Something went wrong on our side. Try again in a moment.'}
        </Alert>
        {back}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {state.offline && <Alert tone="warning">{OFFLINE_COPY}</Alert>}
      <TicketPass ticket={state.ticket} printable />
      <div className="flex flex-wrap gap-3 print:hidden">
        <Button onPress={() => window.print()} leadingIcon={<Printer aria-hidden="true" className="h-4 w-4" />}>
          Print ticket
        </Button>
        {back}
      </div>
    </div>
  );
}
