// @ts-check
// GET /api/config (E01, INV-8): the public values the browser needs to sign
// in. One build serves staging and production, so the apps read these at run
// time instead of baking them in. The publishable key and the Turnstile site
// key are public by design; no secret is ever read here.

import { Hono } from 'hono';
import { json } from '../lib/http.js';

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/config', (c) =>
  json(
    {
      supabaseUrl: String(c.env.SUPABASE_URL ?? ''),
      supabasePublishableKey: String(c.env.SUPABASE_PUBLISHABLE_KEY ?? ''),
      turnstileSiteKey: String(c.env.TURNSTILE_SITE_KEY ?? ''),
    },
    200,
    { 'cache-control': 'public, max-age=300' }
  )
);

export default routes;
