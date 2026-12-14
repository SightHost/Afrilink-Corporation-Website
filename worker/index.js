// @ts-check
// Cloudflare Worker: one app serves the Events API under /api (INV-1, AD-1)
// and the portal app shells under /account, /admin and /checkin (AD-22).
// Only those paths reach this code (see "run_worker_first" in wrangler.jsonc);
// every other URL is served straight from the static Astro build in dist/.
// The scheduled() handler (Cron Trigger, every minute) drains the email
// outbox (AD-14, AD-15).

import { Hono } from 'hono';
import { onError, notFound, wrapNonErrors } from './middleware/errors.js';
import publicRoutes from './routes/public.js';
import checkoutRoutes from './routes/checkout.js';
import payfastRoutes from './routes/payfast.js';
import shellRoutes from './routes/shells.js';
import linkRoutes from './routes/links.js';
import configRoutes from './routes/config.js';
import meRoutes from './routes/me.js';
import meTicketsRoutes from './routes/me-tickets.js';
import meProfileRoutes from './routes/me-profile.js';
import adminRoutes from './routes/admin/index.js';
import { requireAccess } from './middleware/access.js';
import { requireStaff, requireUser } from './middleware/auth.js';
import { drainOutbox } from './jobs/outbox.js';
import { adminPending } from './routes/not-implemented.js';
import { isDemoRequest } from './demo/gate.js';
import demoApp from './demo/app.js';

/** @type {Hono<import('./lib/env.js').AppEnv>} */
export const app = new Hono({ strict: false });

// Client demo (docs/DEMO.md): only when DEMO_MODE is "1" AND the host is not
// afrilinkcorp.co.za does the request go to the fixture-backed demo app.
// Otherwise nothing below changes.
app.use(async (c, next) => {
  if (!isDemoRequest(c.env, c.req.raw)) return next();
  let ctx;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  return demoApp.fetch(c.req.raw, c.env, ctx);
});
app.use(wrapNonErrors);
app.route('/api', publicRoutes);
app.route('/api', checkoutRoutes);
app.route('/api', payfastRoutes);
app.route('/api', linkRoutes);
// Sign-in config and the signed-in caller (E01). Public routes above never
// look at the Authorization header.
app.route('/api', configRoutes);
app.route('/api', meRoutes);
// My Tickets and own details (E01 story 2): requireUser on every route
app.route('/api', meTicketsRoutes);
app.route('/api', meProfileRoutes);
// Staff API (E01-REQ-13): Cloudflare Access first (AD-7), then the Supabase
// session, then a staff role, on every /api/admin/* path. /checkin and
// /api/checkin are not behind Access (AD-7, E01-REQ-14).
app.use('/api/admin/*', requireAccess, requireUser, requireStaff);
app.route('/api/admin', adminRoutes);
// Console reads the demo serves and later epics build: 501 until then
app.route('/api/admin', adminPending);
app.route('/', shellRoutes);

app.onError(onError);
app.notFound(notFound);

/**
 * Cron Trigger handler (wrangler.jsonc `triggers.crons`): drain the outbox.
 * @param {ScheduledController} _controller
 * @param {import('./lib/env.js').Env} env
 * @param {ExecutionContext} ctx
 */
export function scheduled(_controller, env, ctx) {
  if (env.DEMO_MODE === '1') return; // the demo has no outbox (docs/DEMO.md)
  ctx.waitUntil(
    drainOutbox(env).catch((err) => {
      // The drain's finally has already written the heartbeat
      const message = err instanceof Error ? err.message : String(/** @type {any} */ (err)?.message ?? err);
      console.error(JSON.stringify({ job: 'outbox-drain', code: 'DRAIN_FAILED', message }));
    })
  );
}

export default { fetch: app.fetch, scheduled };
