// @ts-check
// Tax documents for the signed-in reader (E02-REQ-47, 48; AD-12).
//
//   GET /api/documents/:id → { id, number, kind, sizeBytes, url, expiresIn }
//
// Reads the document row under the caller's session (userClient via
// requireUser), so the RLS policy on `documents` (can_read_document: the
// buyer, finance, the event team) decides. A document that is someone else's
// and an unknown id both answer 403 FORBIDDEN, so nothing about other
// people's documents leaks. `url` is a short-lived Supabase Storage signed
// URL, made with the caller's own session against the matching storage
// policy. Never systemClient (AD-3).

import { Hono } from 'hono';
import { json, UUID_RE } from '../lib/http.js';
import { requireUser } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';

export const DOCUMENTS_BUCKET = 'documents';
export const SIGNED_URL_TTL_S = 60;
export const NOT_YOUR_DOCUMENT_MESSAGE = "This document isn't on your account.";
export const NOT_READY_MESSAGE = 'This document is still being prepared. Try again in a minute.';
export const UNAVAILABLE_MESSAGE = "This document can't be shown yet. The Afrilink team has been told.";

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/documents/:id', requireUser, async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const db = c.var.db;

  const { data: doc, error } = await db.from('documents').select('id, number, kind').eq('id', id.toLowerCase()).maybeSingle();
  if (error) throw error;
  if (!doc) throw new ApiError(403, 'FORBIDDEN', NOT_YOUR_DOCUMENT_MESSAGE);

  const { data: render, error: renderError } = await db
    .from('document_renders')
    .select('status, storage_path, size_bytes')
    .eq('document_id', doc.id)
    .maybeSingle();
  if (renderError) throw renderError;
  // A refused render is never retried, so "try again in a minute" would be untrue
  if (render?.status === 'refused') throw new ApiError(409, 'DOCUMENT_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  if (!render || render.status !== 'stored' || !render.storage_path) {
    throw new ApiError(409, 'DOCUMENT_NOT_READY', NOT_READY_MESSAGE);
  }

  const { data: signed, error: signError } = await db.storage.from(DOCUMENTS_BUCKET).createSignedUrl(render.storage_path, SIGNED_URL_TTL_S);
  if (signError || !signed?.signedUrl) throw signError ?? new Error('no signed URL');

  return json(
    { id: doc.id, number: doc.number, kind: doc.kind, sizeBytes: render.size_bytes, url: signed.signedUrl, expiresIn: SIGNED_URL_TTL_S },
    200,
    { 'cache-control': 'no-store' }
  );
});

export default routes;
