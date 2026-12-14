#!/usr/bin/env node
// Demo-mode guard (docs/DEMO.md). The client demo (worker/demo/) must never
// reach real people's data or the live domain. Fails (exit 1) when, in
// wrangler.jsonc:
//   1. the top level, env.staging or env.production sets DEMO_MODE (any value),
//      or any environment other than env.demo does;
//   2. env.demo is missing, or does not set DEMO_MODE to "1";
//   3. env.demo has `routes`, a `route` or custom domains, or is not
//      workers.dev only (workers_dev must be true);
//   4. env.demo's name is not afrilink-corporation-demo (so a deploy can never
//      replace the production or staging Worker);
//   5. env.demo requires secrets (the demo needs none) or has cron triggers.
//
// Usage: node scripts/check-demo-mode.mjs [path/to/wrangler.jsonc]

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEMO_ENV = 'demo';
export const DEMO_WORKER_NAME = 'afrilink-corporation-demo';

/**
 * Parse JSONC: // and /* *\/ comments outside strings, and trailing commas.
 * @param {string} text
 */
export function parseJsonc(text) {
  let out = '';
  let i = 0;
  let inString = false;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        out += next ?? '';
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
    } else {
      out += ch;
      i += 1;
    }
  }
  // Trailing commas before } or ] (outside strings: strings were copied whole,
  // and a quoted ",}" would need a quote right before it to match here)
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

/**
 * @param {any} config parsed wrangler config
 * @returns {string[]} problems, one line each
 */
export function checkDemoMode(config) {
  /** @type {string[]} */
  const problems = [];
  const envs = config?.env ?? {};

  if (config?.vars && Object.hasOwn(config.vars, 'DEMO_MODE')) problems.push('top-level vars set DEMO_MODE; only env.demo may');
  for (const [name, env] of Object.entries(envs)) {
    if (name === DEMO_ENV) continue;
    if (/** @type {any} */ (env)?.vars && Object.hasOwn(/** @type {any} */ (env).vars, 'DEMO_MODE')) {
      problems.push(`env.${name} sets DEMO_MODE; only env.demo may (staging and production must never run the demo)`);
    }
  }
  for (const required of ['staging', 'production']) {
    if (!envs[required]) problems.push(`env.${required} is missing; the guard expects it`);
  }

  const demo = envs[DEMO_ENV];
  if (!demo) {
    problems.push('env.demo is missing');
    return problems;
  }
  if (demo.vars?.DEMO_MODE !== '1') problems.push('env.demo must set vars.DEMO_MODE to "1"');
  if (demo.name !== DEMO_WORKER_NAME) problems.push(`env.demo name must be ${DEMO_WORKER_NAME} (got ${JSON.stringify(demo.name)})`);
  if (demo.workers_dev !== true) problems.push('env.demo must be workers.dev only (workers_dev: true)');
  if (Array.isArray(demo.routes) ? demo.routes.length > 0 : demo.routes !== undefined) problems.push('env.demo must have no routes or custom domains');
  if (demo.route !== undefined) problems.push('env.demo must have no route');
  if (demo.secrets?.required?.length) problems.push('env.demo must not require secrets');
  if (demo.triggers?.crons?.length) problems.push('env.demo must not have cron triggers');
  return problems;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const file = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.jsonc'));
  const problems = checkDemoMode(parseJsonc(readFileSync(file, 'utf8')));
  if (problems.length) {
    console.error(`demo-mode guard: ${problems.length} problem(s) in ${file}`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('demo-mode guard: ok');
}
