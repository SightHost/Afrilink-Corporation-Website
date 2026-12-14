// @ts-check
// GET /api/me (E01): the signed-in caller and their own roles. Reads under
// the caller's RLS (userClient via requireUser), and filters to the caller's
// rows as well, so an admin (who may read every row) still gets only theirs.
// `access` says which apps to offer; the database enforces the rest (INV-7).

import { Hono } from 'hono';
import { json } from '../lib/http.js';
import { requireUser } from '../middleware/auth.js';
import { roleAccess } from '../lib/roles.js';

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/me', requireUser, async (c) => {
  const user = c.var.user;
  const { data, error } = await c.var.db
    .from('user_roles')
    .select('role, event_id')
    .eq('user_id', user.id)
    .order('role', { ascending: true });
  if (error) throw error;
  const rows = /** @type {Array<{ role: string, event_id: number | null }>} */ (data ?? []);
  return json(
    {
      user: { id: user.id, email: user.email },
      roles: rows.map((r) => ({ role: r.role, eventId: r.event_id ?? null })),
      access: roleAccess(rows),
    },
    200,
    { 'cache-control': 'no-store' }
  );
});

export default routes;
