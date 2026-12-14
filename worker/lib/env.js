// @ts-check
// JSDoc types for the Worker's bindings. Non-secret values come from
// wrangler.jsonc `vars` per environment; secrets from `secrets.required`.

/**
 * @typedef {object} Env
 * @property {{ fetch: (request: Request) => Promise<Response> }} ASSETS static Astro build
 * @property {string} SITE_URL
 * @property {string} SUPABASE_URL
 * @property {string} SUPABASE_PUBLISHABLE_KEY
 * @property {string} SUPABASE_SECRET_KEY secret; read only by lib/supabase.js systemClient()
 * @property {string} PAYFAST_MODE "sandbox" or "live"
 * @property {string} PAYFAST_MERCHANT_ID secret
 * @property {string} PAYFAST_MERCHANT_KEY secret
 * @property {string} PAYFAST_PASSPHRASE secret
 * @property {string} [PAYFAST_ITN_SOURCE_RANGES] comma-separated IPv4 CIDRs PayFast sends ITNs from; unset = worker/payfast.js DEFAULT_ITN_SOURCE_RANGES
 * @property {string} [RESEND_API_KEY] secret
 * @property {string} EVENTS_FROM_EMAIL
 * @property {string} LINK_SIGNING_SECRET secret, at least 32 characters; signs /api/links/* (AD-12, AD-14)
 * @property {string} ACCESS_TEAM_DOMAIN Cloudflare Access team domain, e.g. "afrilink.cloudflareaccess.com" (AD-7)
 * @property {string} ACCESS_AUD Access application audience (AUD) tag for /admin/* and /api/admin/*
 * @property {string} TURNSTILE_SITE_KEY public Turnstile site key for the sign-in and checkout forms (sent by /api/config)
 * @property {string} TURNSTILE_SECRET_KEY secret; verifies checkout Turnstile tokens (middleware/turnstile.js, INV-8)
 * @property {string} [DEMO_MODE] "1" only in the `demo` Wrangler environment (docs/DEMO.md); never set for staging or production
 * @property {string} [DEMO_SIGNING_KEY] optional demo secret (32+ chars) so demo sessions survive across isolates
 */

/**
 * The signed-in caller, set by middleware/auth.js requireUser (E01).
 * @typedef {object} AuthUser
 * @property {string} id Supabase user id (`sub`)
 * @property {string | null} email
 */

/**
 * Per-request values set by middleware.
 * @typedef {object} Variables
 * @property {AuthUser} user requireUser
 * @property {import('@supabase/supabase-js').SupabaseClient} db requireUser: a userClient under the caller's RLS
 * @property {Array<{ role: string, event_id: number | null }>} roles requireStaff: the caller's own user_roles rows
 */

/** @typedef {{ Bindings: Env, Variables: Variables }} AppEnv */

export {};
