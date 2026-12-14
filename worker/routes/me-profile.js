// @ts-check
// The caller's own delegate details (E01-REQ-19; OKR-3).
//
//   GET /api/me/profile  → { profile: { email, firstName, lastName, phone, jobTitle, company } | null }
//   PUT /api/me/profile  { firstName, lastName, phone?, jobTitle?, company? } → { profile }
//
// GET reads the caller's delegates row under RLS ("delegates read own
// record"), filtered to the caller as well. PUT goes through
// update_my_details(), which changes only the caller's row, audits the
// changed field names and records `details_saved`. The body is strict:
// an unknown key, `email` included, is 400 INVALID_REQUEST, because a delegate
// never changes their own email (AD-16). Value rules live in the function
// (INVALID_DETAILS); no linked delegate → 403 FORBIDDEN. Never systemClient.

import { Hono } from 'hono';
import { z } from 'zod';
import { json } from '../lib/http.js';
import { requireUser } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { throwDbError } from '../lib/db-errors.js';

export const INVALID_REQUEST_MESSAGE = 'Check the details you entered and try again.';

/** Shape only; the function checks the values. Generous caps bound the body. */
const optionalText = z.string().max(1000).nullable().optional();
export const ProfileBody = z
  .object({
    firstName: z.string().max(1000),
    lastName: z.string().max(1000),
    phone: optionalText,
    jobTitle: optionalText,
    company: optionalText,
  })
  .strict();

/**
 * @param {{ email: string, first_name: string | null, last_name: string | null, phone: string | null, job_title: string | null, company: string | null }} r
 */
export const toProfileDto = (r) => ({
  email: r.email,
  firstName: r.first_name,
  lastName: r.last_name,
  phone: r.phone,
  jobTitle: r.job_title,
  company: r.company,
});

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/me/profile', requireUser, async (c) => {
  const { data, error } = await c.var.db
    .from('delegates')
    .select('email, first_name, last_name, phone, job_title, company')
    .eq('user_id', c.var.user.id)
    .maybeSingle();
  if (error) throw error;
  return json({ profile: data ? toProfileDto(data) : null }, 200, { 'cache-control': 'no-store' });
});

routes.put('/me/profile', requireUser, async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', INVALID_REQUEST_MESSAGE);
  }
  const parsed = ProfileBody.safeParse(body);
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', INVALID_REQUEST_MESSAGE);
  const p = parsed.data;

  const { data, error } = await c.var.db.rpc('update_my_details', {
    p_first_name: p.firstName,
    p_last_name: p.lastName,
    p_phone: p.phone ?? null,
    p_job_title: p.jobTitle ?? null,
    p_company: p.company ?? null,
  });
  if (error) throwDbError(error);
  return json({ profile: toProfileDto(data) }, 200, { 'cache-control': 'no-store' });
});

export default routes;
