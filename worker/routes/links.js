// @ts-check
// GET and POST /api/links/:purpose/:id?exp=&sig= (F0-REQ-22, AD-12, AD-14):
// HMAC-signed links in emails, so guests reach a document or unsubscribe
// without an account. POST is for one-click List-Unsubscribe (RFC 8058).
//
// This module owns the signature check. Each purpose gets a handler when its
// epic lands (documents: E02 tax invoices; unsubscribe: E07 consents); until
// then a valid link answers 404 NOT_FOUND. AD-3 allowlists this module for
// systemClient, which those handlers will need.

import { Hono } from 'hono';
import { verifyLink } from '../lib/signed-link.js';
import { ApiError } from '../middleware/errors.js';

export const LINK_PURPOSES = Object.freeze(['documents', 'unsubscribe']);

/**
 * Handlers by purpose, added by later epics. Each receives the verified id.
 * @type {Readonly<Record<string, (c: import('hono').Context<import('../lib/env.js').AppEnv>, id: string) => Response | Promise<Response>>>}
 */
const handlers = Object.freeze({});

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

/** @param {import('hono').Context<import('../lib/env.js').AppEnv>} c */
async function handleLink(c) {
  const purpose = c.req.param('purpose');
  const id = c.req.param('id');
  if (!LINK_PURPOSES.includes(purpose)) throw new ApiError(404, 'NOT_FOUND', 'Not found');

  // A missing or short secret throws, which is a configuration error (500 INTERNAL)
  const check = await verifyLink(c.env.LINK_SIGNING_SECRET, {
    purpose,
    id,
    exp: c.req.query('exp') ?? null,
    sig: c.req.query('sig') ?? null,
  });
  if (!check.ok) {
    if (check.status === 410) throw new ApiError(403, 'LINK_EXPIRED', 'This link has expired.');
    throw new ApiError(403, 'LINK_INVALID', 'This link is not valid.');
  }

  const handler = Object.hasOwn(handlers, purpose) ? handlers[purpose] : null;
  if (!handler) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  return handler(c, id);
}

routes.get('/links/:purpose/:id', handleLink);
routes.post('/links/:purpose/:id', handleLink);

export default routes;
