#!/usr/bin/env node
// AD-3 import guard and AD-25 legacy-key check over worker/**/*.js (tests excluded).
//
// Fails (exit 1, naming the file) when:
//   1. a file mentions the legacy SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY;
//   2. code (not comments) outside worker/lib/supabase.js mentions SUPABASE_SECRET_KEY;
//   3. a module outside the allowlist imports `systemClient` from
//      worker/lib/supabase.js: by name, as a namespace (`* as`), by default
//      import, or by re-export (`export { systemClient } from`, `export * from`);
//   4. a module outside the allowlist, other than worker/index.js (the app entry
//      that mounts routes), imports an allowlisted module, except
//      worker/jobs/kick.js. This closes the "through imports" path.
//
// Allowlist (AD-3): routes/payfast.js, routes/public.js, routes/checkout.js,
// routes/links.js and everything under jobs/.
//
// Usage: node scripts/check-system-client.mjs [repoRoot]

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPABASE_LIB = 'worker/lib/supabase.js';
const APP_ENTRY = 'worker/index.js';
const KICK = 'worker/jobs/kick.js';
const ALLOWED_FILES = new Set([
  'worker/routes/payfast.js',
  'worker/routes/public.js',
  'worker/routes/checkout.js',
  'worker/routes/links.js',
]);
const LEGACY_KEYS = ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY'];

/** @param {string} file repo-relative posix path */
export const isAllowlisted = (file) => ALLOWED_FILES.has(file) || file.startsWith('worker/jobs/');

/** @param {string} file repo-relative posix path */
const isTest = (file) => file.endsWith('.test.js') || file.startsWith('worker/test/');

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(m?js)$/.test(name)) out.push(full);
  }
  return out;
}

/** Remove comments so commented-out imports and notes do not count. */
function stripComments(/** @type {string} */ src) {
  // One pass, so `/*` inside a line comment or a string never opens a block
  // comment (a regex did, and hid the imports that followed).
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
    } else if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      out += ' ';
    } else if (c === '"' || c === "'" || c === '`') {
      out += c;
      i++;
      while (i < n && src[i] !== c) {
        // An unterminated ' or " ends at the line break (a quote inside a regex literal)
        if (c !== '`' && src[i] === '\n') break;
        if (src[i] === '\\' && i + 1 < n) out += src[i++];
        out += src[i++];
      }
      if (i < n && src[i] === c) {
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * Every static import, re-export and dynamic import in a module.
 * @param {string} src
 * @returns {Array<{ clause: string, specifier: string, kind: 'import' | 'export' | 'dynamic' }>}
 */
export function parseImports(src) {
  const code = stripComments(src);
  const found = [];
  const stmt = /\b(import|export)\s+([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (const m of code.matchAll(stmt)) {
    found.push({ kind: /** @type {'import' | 'export'} */ (m[1]), clause: m[2].trim(), specifier: m[3] });
  }
  for (const m of code.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) {
    found.push({ kind: 'import', clause: '', specifier: m[1] });
  }
  for (const m of code.matchAll(/\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g)) {
    found.push({ kind: 'dynamic', clause: '*', specifier: m[1] });
  }
  return found;
}

/**
 * Does this import clause bring in (or pass on) systemClient?
 * @param {{ clause: string, kind: string }} imp
 */
export function reachesSystemClient({ clause, kind }) {
  if (kind === 'dynamic') return true; // the whole module object
  if (/^\*/.test(clause)) return true; // `import * as x` / `export * from`
  const braces = clause.match(/\{([^}]*)\}/);
  if (braces && braces[1].split(',').some((part) => part.trim().split(/\s+as\s+/)[0].trim() === 'systemClient')) return true;
  // A default import (`import x from` or `import x, { ... } from`)
  const beforeBrace = clause.split('{')[0].replace(/,\s*$/, '').trim();
  return kind === 'import' && beforeBrace !== '' && !beforeBrace.startsWith('*');
}

/**
 * @param {string} root repository root
 * @returns {string[]} violations, one line each, naming the file
 */
export function checkSystemClient(root) {
  const workerDir = join(root, 'worker');
  const files = walk(workerDir)
    .map((f) => relative(root, f).split(sep).join('/'))
    .filter((f) => !isTest(f))
    .sort();
  /** @type {string[]} */
  const problems = [];

  for (const file of files) {
    const src = readFileSync(join(root, file), 'utf8');
    for (const key of LEGACY_KEYS) {
      if (src.includes(key)) problems.push(`${file}: mentions the legacy key ${key}; use SUPABASE_SECRET_KEY or SUPABASE_PUBLISHABLE_KEY via worker/lib/supabase.js`);
    }
    if (file !== SUPABASE_LIB && stripComments(src).includes('SUPABASE_SECRET_KEY')) {
      problems.push(`${file}: reads SUPABASE_SECRET_KEY; only ${SUPABASE_LIB} systemClient() may`);
    }

    for (const imp of parseImports(src)) {
      if (!imp.specifier.startsWith('.')) continue;
      let target = posix.normalize(posix.join(posix.dirname(file), imp.specifier));
      if (!/\.m?js$/.test(target)) target += '.js'; // extensionless specifier
      if (target === file) continue;

      if (target === SUPABASE_LIB && file !== SUPABASE_LIB && !isAllowlisted(file) && reachesSystemClient(imp)) {
        problems.push(`${file}: imports systemClient from ${SUPABASE_LIB} but is not on the AD-3 allowlist`);
      }
      if (isAllowlisted(target) && target !== KICK && !isAllowlisted(file) && file !== APP_ENTRY) {
        problems.push(`${file}: imports ${target}, which can reach systemClient; only ${KICK} may be imported from outside the allowlist`);
      }
    }
  }
  return problems;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = checkSystemClient(root);
  if (problems.length) {
    console.error(`systemClient guard (AD-3): ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('systemClient guard (AD-3): ok');
}
