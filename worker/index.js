// @ts-check
// Cloudflare Worker: one app serves the Events API under /api (INV-1, AD-1)
// and the portal app shells under /account, /admin and /checkin (AD-22).
// Only those paths reach this code (see "run_worker_first" in wrangler.jsonc);
// every other URL is served straight from the static Astro build in dist/.

import { Hono } from 'hono';
import { onError, notFound, wrapNonErrors } from './middleware/errors.js';
import publicRoutes from './routes/public.js';
import checkoutRoutes from './routes/checkout.js';
import payfastRoutes from './routes/payfast.js';
import shellRoutes from './routes/shells.js';

/** @type {Hono<import('./lib/env.js').AppEnv>} */
export const app = new Hono({ strict: false });

app.use(wrapNonErrors);
app.route('/api', publicRoutes);
app.route('/api', checkoutRoutes);
app.route('/api', payfastRoutes);
app.route('/', shellRoutes);

app.onError(onError);
app.notFound(notFound);

export default { fetch: app.fetch };
