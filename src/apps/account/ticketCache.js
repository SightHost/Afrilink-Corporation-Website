// @ts-check
// Offline copy of My Tickets (EXPERIENCE.md "Offline (portal)", INV-14): the
// last list loaded for a user, in localStorage under
// `afrilink-my-tickets:v1:<userId>`, so the QR codes still open at the door
// without a connection. Sign-out removes every `afrilink-my-tickets:` key.
// Storage failures (private mode, quota) are ignored: the copy is a comfort,
// never the source of truth.

export const CACHE_PREFIX = 'afrilink-my-tickets:';
export const cacheKey = (/** @type {string} */ userId) => `${CACHE_PREFIX}v1:${userId}`;

/** @returns {Storage | null} */
function storage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} userId
 * @param {any[]} tickets
 */
export function saveTickets(userId, tickets) {
  try {
    storage()?.setItem(cacheKey(userId), JSON.stringify({ savedAt: new Date().toISOString(), tickets }));
  } catch {
    // ignored
  }
}

/**
 * @param {string} userId
 * @returns {{ savedAt: string, tickets: any[] } | null}
 */
export function loadTickets(userId) {
  try {
    const raw = storage()?.getItem(cacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.tickets) ? parsed : null;
  } catch {
    return null;
  }
}

/** Remove every saved copy, for every user (sign-out). */
export function clearTicketCache() {
  const s = storage();
  if (!s) return;
  try {
    const keys = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // ignored
  }
}
