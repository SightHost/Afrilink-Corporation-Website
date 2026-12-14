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
 * @property {string} [PAYFAST_IP_CHECK] "off" disables the ITN source-IP check
 * @property {string} [RESEND_API_KEY] secret
 * @property {string} EVENTS_FROM_EMAIL
 */

/** @typedef {{ Bindings: Env }} AppEnv */

export {};
