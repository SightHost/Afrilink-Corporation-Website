// node:test cases for scripts/check-demo-mode.mjs (docs/DEMO.md): staging and
// production never run the demo, and the demo environment stays a
// workers.dev-only Worker of its own.
// Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDemoMode, DEMO_WORKER_NAME, parseJsonc } from './check-demo-mode.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'check-demo-mode.mjs');
const WRANGLER = join(HERE, '..', 'wrangler.jsonc');

const real = () => parseJsonc(readFileSync(WRANGLER, 'utf8'));

/** A config that passes; `patch` edits a deep copy. */
function config(patch = (/** @type {any} */ _c) => {}) {
  const c = {
    name: 'afrilink-corporation-local',
    vars: { SITE_URL: 'http://localhost:8787' },
    env: {
      staging: { name: 'afrilink-corporation-staging', workers_dev: true, vars: { SITE_URL: 'https://x.workers.dev' } },
      production: { name: 'afrilink-corporation', workers_dev: false, vars: { SITE_URL: 'https://afrilinkcorp.co.za' }, routes: [{ pattern: 'afrilinkcorp.co.za', custom_domain: true }] },
      demo: { name: DEMO_WORKER_NAME, workers_dev: true, vars: { DEMO_MODE: '1' } },
    },
  };
  patch(c);
  return c;
}

test('the real wrangler.jsonc passes', () => {
  assert.deepEqual(checkDemoMode(real()), []);
});

test('the real staging and production environments never set DEMO_MODE', () => {
  const c = real();
  for (const name of ['staging', 'production']) {
    assert.ok(c.env[name], `env.${name} exists`);
    assert.equal(Object.hasOwn(c.env[name].vars ?? {}, 'DEMO_MODE'), false, `env.${name} must not set DEMO_MODE`);
  }
  assert.equal(Object.hasOwn(c.vars ?? {}, 'DEMO_MODE'), false, 'top level must not set DEMO_MODE');
});

test('the real demo environment is workers.dev only, with no routes, secrets or crons', () => {
  const demo = real().env.demo;
  assert.equal(demo.name, DEMO_WORKER_NAME);
  assert.equal(demo.workers_dev, true);
  assert.equal(demo.vars.DEMO_MODE, '1');
  assert.equal(demo.routes, undefined);
  assert.equal(demo.route, undefined);
  assert.equal(demo.secrets?.required?.length ?? 0, 0);
  assert.equal(demo.triggers, undefined);
});

test('a passing config has no problems', () => {
  assert.deepEqual(checkDemoMode(config()), []);
});

for (const [label, patch, expected] of [
  ['production sets DEMO_MODE', (/** @type {any} */ c) => (c.env.production.vars.DEMO_MODE = '1'), /env\.production sets DEMO_MODE/],
  ['production sets DEMO_MODE to "0"', (/** @type {any} */ c) => (c.env.production.vars.DEMO_MODE = '0'), /env\.production sets DEMO_MODE/],
  ['staging sets DEMO_MODE', (/** @type {any} */ c) => (c.env.staging.vars.DEMO_MODE = '1'), /env\.staging sets DEMO_MODE/],
  ['the top level sets DEMO_MODE', (/** @type {any} */ c) => (c.vars.DEMO_MODE = '1'), /top-level vars set DEMO_MODE/],
  ['demo gets a custom domain', (/** @type {any} */ c) => (c.env.demo.routes = [{ pattern: 'demo.afrilinkcorp.co.za', custom_domain: true }]), /no routes/],
  ['demo gets a route', (/** @type {any} */ c) => (c.env.demo.route = 'afrilinkcorp.co.za/*'), /no route/],
  ['demo takes the production name', (/** @type {any} */ c) => (c.env.demo.name = 'afrilink-corporation'), /name must be/],
  ['demo is not on workers.dev', (/** @type {any} */ c) => (c.env.demo.workers_dev = false), /workers\.dev only/],
  ['demo does not set DEMO_MODE', (/** @type {any} */ c) => delete c.env.demo.vars.DEMO_MODE, /must set vars\.DEMO_MODE/],
  ['demo requires secrets', (/** @type {any} */ c) => (c.env.demo.secrets = { required: ['SUPABASE_SECRET_KEY'] }), /must not require secrets/],
  ['demo has crons', (/** @type {any} */ c) => (c.env.demo.triggers = { crons: ['* * * * *'] }), /cron/],
  ['demo is missing', (/** @type {any} */ c) => delete c.env.demo, /env\.demo is missing/],
]) {
  test(`fails when ${label}`, () => {
    const problems = checkDemoMode(config(/** @type {any} */ (patch)));
    assert.ok(problems.some((p) => /** @type {RegExp} */ (expected).test(p)), problems.join('\n'));
  });
}

test('parseJsonc keeps // inside strings and drops comments and trailing commas', () => {
  const parsed = parseJsonc('{\n  // a comment\n  "url": "https://x.dev/a", /* block */\n  "list": [1, 2,],\n}\n');
  assert.deepEqual(parsed, { url: 'https://x.dev/a', list: [1, 2] });
});

test('CLI: exit 0 on the repo config, exit 1 naming the problem otherwise', () => {
  const ok = spawnSync(process.execPath, [SCRIPT, WRANGLER], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const dir = mkdtempSync(join(tmpdir(), 'demo-guard-'));
  const bad = join(dir, 'wrangler.jsonc');
  writeFileSync(bad, JSON.stringify(config((c) => (c.env.production.vars.DEMO_MODE = '1'))));
  const r = spawnSync(process.execPath, [SCRIPT, bad], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /env\.production sets DEMO_MODE/);
});
