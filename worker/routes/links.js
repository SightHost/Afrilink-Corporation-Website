// @ts-check
// GET and POST /api/links/:purpose/:id?exp=&sig= (F0-REQ-22, AD-12, AD-14):
// HMAC-signed links in emails, so guests reach a document or unsubscribe
// without an account. POST is for one-click List-Unsubscribe (RFC 8058).
//
// This module owns the signature check. Each purpose gets a handler when its
// epic lands (documents: E02 tax invoices, below; unsubscribe: E07 consents);
// until then a valid link answers 404 NOT_FOUND. AD-3 allowlists this module
// for systemClient: the link itself is the reader's authority, there is no
// session.

import { Hono } from 'hono';
import { verifyLink } from '../lib/signed-link.js';
import { systemClient } from '../lib/supabase.js';
import { UUID_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';

export const LINK_PURPOSES = Object.freeze(['documents', 'unsubscribe']);
export const DOCUMENTS_BUCKET = 'documents';

/**
 * documents (E02-REQ-46): stream the stored PDF. The email carries this link,
 * never the PDF itself (AD-12). A document with no stored PDF answers 404.
 * @param {import('hono').Context<import('../lib/env.js').AppEnv>} c
 * @param {string} id the verified document id
 */
async function documentLink(c, id) {
  if (!UUID_RE.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const supabase = systemClient(c.env);
  const { data: render, error } = await supabase
    .from('document_renders')
    .select('status, storage_path, documents(number)')
    .eq('document_id', id.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  if (!render || render.status !== 'stored' || !render.storage_path) throw new ApiError(404, 'NOT_FOUND', 'Not found');

  const { data: file, error: readError } = await supabase.storage.from(DOCUMENTS_BUCKET).download(render.storage_path);
  if (readError || !file) throw readError ?? new ApiError(404, 'NOT_FOUND', 'Not found');
  const number = String(/** @type {any} */ (render.documents)?.number ?? 'document').replace(/[^A-Za-z0-9-]/g, '');
  return new Response(file, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${number}.pdf"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * Handlers by purpose, added by later epics. Each receives the verified id.
 * @type {Readonly<Record<string, (c: import('hono').Context<import('../lib/env.js').AppEnv>, id: string) => Response | Promise<Response>>>}
 */
const handlers = Object.freeze({ documents: documentLink });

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
