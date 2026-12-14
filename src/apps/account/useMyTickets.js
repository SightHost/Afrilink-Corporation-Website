// @ts-check
// Loads GET /api/me/tickets for the signed-in person and keeps the offline
// copy (ticketCache.js). A NETWORK failure falls back to the saved copy
// (`offline: true`); with no saved copy it is an error with a retry.
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '../../lib/api/client.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { loadTickets, saveTickets } from './ticketCache.js';

/**
 * @typedef {{ status: 'loading' }
 *   | { status: 'ready', tickets: any[], offline: boolean, savedAt?: string }
 *   | { status: 'error', offline: boolean }} MyTicketsState
 */

/** @returns {MyTicketsState & { retry: () => void }} */
export function useMyTickets() {
  const auth = useAuth();
  const userId = auth.me?.user.id ?? null;
  const [state, setState] = useState(/** @type {MyTicketsState} */ ({ status: 'loading' }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    setState({ status: 'loading' });
    apiFetch('/api/me/tickets', {}, { getAccessToken: auth.getAccessToken })
      .then((body) => {
        if (!live) return;
        const tickets = Array.isArray(body?.tickets) ? body.tickets : [];
        saveTickets(userId, tickets);
        setState({ status: 'ready', tickets, offline: false });
      })
      .catch((err) => {
        if (!live) return;
        const offline = err instanceof ApiError && err.code === 'NETWORK';
        const saved = offline ? loadTickets(userId) : null;
        if (saved) setState({ status: 'ready', tickets: saved.tickets, offline: true, savedAt: saved.savedAt });
        else setState({ status: 'error', offline });
      });
    return () => {
      live = false;
    };
  }, [userId, auth.getAccessToken, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
