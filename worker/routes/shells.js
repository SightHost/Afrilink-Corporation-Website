// @ts-check
// Portal app shells (AD-22, F0-REQ-18). wrangler.jsonc `run_worker_first`
// sends /account, /admin and /checkin (and everything under them) here. A real
// static asset under those paths is served as itself; any other GET or HEAD
// gets the app's prerendered shell (/<prefix>/index.html) with status 200, so
// client-side deep links work; that response carries `X-Robots-Tag: noindex`
// (the shell pages also carry a robots meta tag). Asset URLs in Astro output are root-absolute,
// so the shell resolves its scripts and styles from any depth.

import { Hono } from 'hono';

/** URL prefix → the shell page that serves it. */
export const APP_PREFIXES = ['account', 'admin', 'checkin'];

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const shells = new Hono({ strict: false });

/** @param {import('hono').Context<import('../lib/env.js').AppEnv>} c */
async function serveShell(c) {
  const asset = await c.env.ASSETS.fetch(c.req.raw);
  if (asset.status !== 404) return asset;

  const prefix = c.req.path.split('/')[1];
  const shellUrl = new URL(`/${prefix}/`, c.req.url);
  // A ranged read of the shell would come back 206; the shell is always sent whole.
  const headers = new Headers(c.req.raw.headers);
  headers.delete('range');
  headers.delete('if-range');
  const shell = await c.env.ASSETS.fetch(new Request(shellUrl, { method: c.req.method, headers }));
  // A revalidating reload (If-None-Match) gets the shell's 304 as-is.
  if (shell.status === 304) return shell;
  if (!shell.ok) return asset;
  // Any path under a prefix answers with the shell: keep that URL space out of search results.
  const shellHeaders = new Headers(shell.headers);
  shellHeaders.set('x-robots-tag', 'noindex');
  return new Response(shell.body, { status: 200, headers: shellHeaders });
}

for (const prefix of APP_PREFIXES) {
  shells.on(['GET', 'HEAD'], [`/${prefix}`, `/${prefix}/*`], serveShell);
}

export default shells;
