#!/usr/bin/env node
// AD-21 / INV-13 raw-element guard (F0-REQ-15).
//
// Pages, views, components and apps build buttons and form controls from the
// shared library in src/ui (imported from src/ui/index.js). This guard fails
// (exit 1) when any file under src/ outside src/ui/ contains:
//   - a raw JSX/HTML element: <button, <input, <select or <textarea
//     (exact lower-case tag names, so <Button and <inputs do not count);
//   - createElement('button' | 'input' | 'select' | 'textarea').
// Each finding prints as `path:line element`.
//
// Scope is exactly those four elements (story 1.6 Design Notes); the longer
// list in EXPERIENCE.md "Governance" is not enforced in F0.
//
// Usage: node scripts/check-ui-guard.mjs [repoRoot]

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ELEMENTS = ['button', 'input', 'select', 'textarea'];
const EXTENSIONS = /\.(js|jsx|ts|tsx|astro|mjs)$/;
const TAG = new RegExp(`<(${ELEMENTS.join('|')})\\b`, 'g');
const CREATE = new RegExp(`createElement\\(\\s*['"\`](${ELEMENTS.join('|')})['"\`]`, 'g');

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (EXTENSIONS.test(name)) out.push(full);
  }
  return out;
}

/**
 * Raw elements in one source text.
 * @param {string} src
 * @returns {Array<{ line: number, element: string }>}
 */
export function findRawElements(src) {
  const found = [];
  const lines = src.split(/\r?\n/);
  lines.forEach((text, i) => {
    for (const m of text.matchAll(TAG)) found.push({ line: i + 1, element: `<${m[1]}>` });
    for (const m of text.matchAll(CREATE)) found.push({ line: i + 1, element: `createElement('${m[1]}')` });
  });
  return found;
}

/**
 * @param {string} root repository root
 * @returns {string[]} one `path:line element` per finding
 */
export function checkUiGuard(root) {
  // No catch: a missing or unreadable src/ must fail the build, not pass it.
  const files = walk(join(root, 'src'));
  /** @type {string[]} */
  const problems = [];
  for (const full of files) {
    const file = relative(root, full).split(sep).join('/');
    if (file.startsWith('src/ui/')) continue;
    for (const { line, element } of findRawElements(readFileSync(full, 'utf8'))) {
      problems.push(`${file}:${line} ${element}`);
    }
  }
  return problems.sort();
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = checkUiGuard(root);
  if (problems.length) {
    console.error(`src/ui raw-element guard (AD-21): ${problems.length} raw element(s) outside src/ui; use src/ui/index.js`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('src/ui raw-element guard (AD-21): ok');
}
