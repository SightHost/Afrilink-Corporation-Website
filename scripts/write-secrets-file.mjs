#!/usr/bin/env node
// Writes the Worker secrets listed in wrangler.jsonc `secrets.required` from
// environment variables into a JSON file for `wrangler deploy --secrets-file`.
// Used by the CI deploy jobs; fails (naming them) when any secret is unset, so
// a deploy never goes out with a missing secret (F0-REQ-04).
//
// Usage: node scripts/write-secrets-file.mjs <output.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/write-secrets-file.mjs <output.json>');
  process.exit(2);
}

// The top-level list; every environment in wrangler.jsonc repeats the same names.
const config = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.jsonc'), 'utf8');
const match = config.match(/"secrets"\s*:\s*\{\s*"required"\s*:\s*\[([^\]]*)\]/);
if (!match) {
  console.error('wrangler.jsonc has no secrets.required list');
  process.exit(1);
}
const names = [...match[1].matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]);

const missing = names.filter((n) => !process.env[n]);
if (missing.length) {
  console.error(`Missing required secrets: ${missing.join(', ')}. Add them to this GitHub environment.`);
  process.exit(1);
}

writeFileSync(out, JSON.stringify(Object.fromEntries(names.map((n) => [n, process.env[n]]))), { mode: 0o600 });
console.log(`Wrote ${names.length} secrets (${names.join(', ')}) to ${out}`);
