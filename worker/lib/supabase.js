// @ts-check
// Supabase client factories for the Worker (AD-2, AD-3, AD-25).
//
// - systemClient(env) uses the secret key and bypasses RLS. This file is the
//   only place that reads SUPABASE_SECRET_KEY. Only the modules allowlisted in
//   scripts/check-system-client.mjs may import systemClient; CI fails otherwise.
// - userClient(env, authorization) uses the publishable key and forwards the
//   caller's Authorization header, so RLS applies to every query.

import { createClient } from '@supabase/supabase-js';

/**
 * @typedef {object} SupabaseEnv
 * @property {string} SUPABASE_URL
 * @property {string} [SUPABASE_PUBLISHABLE_KEY]
 * @property {string} [SUPABASE_SECRET_KEY]
 */

const AUTH_OPTIONS = { persistSession: false, autoRefreshToken: false };

/**
 * Client for system contexts only (ITN, public reads, guest checkout, jobs).
 * @param {SupabaseEnv} env
 */
export function systemClient(env) {
  return createClient(env.SUPABASE_URL, /** @type {string} */ (env.SUPABASE_SECRET_KEY), {
    auth: AUTH_OPTIONS,
  });
}

/**
 * Client that queries as the signed-in caller, under RLS.
 * @param {SupabaseEnv} env
 * @param {string} authorization the caller's `Authorization` header (`Bearer <access token>`)
 */
export function userClient(env, authorization) {
  return createClient(env.SUPABASE_URL, /** @type {string} */ (env.SUPABASE_PUBLISHABLE_KEY), {
    auth: AUTH_OPTIONS,
    global: { headers: { Authorization: authorization } },
  });
}
