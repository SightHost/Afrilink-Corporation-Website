// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

const base = process.env.BASE_PATH || '/';
// Redirect targets aren't given the base path by Astro, so add it here
const withBase = (path) => `${base.replace(/\/$/, '')}${path}`;

// https://astro.build/config
export default defineConfig({
  // Production domain; the GitHub Pages workflow overrides it via SITE_URL
  site: process.env.SITE_URL || 'https://afrilinkcorp.co.za',
  base,
  integrations: [react()],
  // Keep old links working: the Partner page was merged into Contact, and the
  // Shareholders page was removed, its board moving to Governance
  redirects: {
    '/partner': withBase('/contact'),
    '/about/shareholders': withBase('/governance#board'),
  },
  // During `npm run dev`, send /api calls to the local Worker (`npm run dev:api`)
  vite: {
    server: { proxy: { '/api': 'http://localhost:8787' } },
    // Footer copyright year, fixed when the site is built (no client-side date)
    define: { 'import.meta.env.BUILD_YEAR': JSON.stringify(new Date().getFullYear()) },
  },
});
