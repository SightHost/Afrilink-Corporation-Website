// Worker tests run inside the Workers runtime (workerd) through
// @cloudflare/vitest-pool-workers 0.23 (vitest 4 plugin API). Tests import the
// Worker modules directly and pass their own env, and every outside call
// (Supabase, PayFast, DNS, Resend) goes to the in-memory fake in
// worker/test/fake-backend.js, so no network, account or dist/ build is needed.
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      miniflare: {
        // wrangler.jsonc uses 2026-10-01, but the workerd that
        // vitest-pool-workers 0.23.0 pins (1.20260815) supports dates up to
        // 2026-08-22 only and refuses to start with a newer one. Nothing the
        // Worker uses changed between those dates. Move this to the wrangler
        // date when the pool's workerd catches up.
        compatibilityDate: '2026-08-22',
        compatibilityFlags: ['nodejs_compat'],
      },
    }),
  ],
  test: {
    include: ['worker/**/*.test.js'],
  },
});
