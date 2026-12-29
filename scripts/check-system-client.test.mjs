// node:test cases for scripts/check-system-client.mjs (AD-3 guard, legacy-key check).
// Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSystemClient } from './check-system-client.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-system-client.mjs');

const LIB = `export function systemClient(env) { return env.SUPABASE_SECRET_KEY; }
export function userClient(env, auth) { return [env.SUPABASE_PUBLISHABLE_KEY, auth]; }
`;

/** A minimal repo that passes; `extra` adds or overrides files. */
function fixture(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'guard-'));
  const files = {
    'worker/lib/supabase.js': LIB,
    'worker/routes/public.js': `import { systemClient } from '../lib/supabase.js';\nexport default systemClient;\n`,
    'worker/routes/checkout.js': `import { systemClient as sys } from '../lib/supabase.js';\nexport default sys;\n`,
    'worker/jobs/outbox.js': `import * as db from '../lib/supabase.js';\nexport const drain = db.systemClient;\n`,
    'worker/jobs/kick.js': `import { drain } from './outbox.js';\nexport const kickOutbox = drain;\n`,
    'worker/routes/me.js': `import { userClient } from '../lib/supabase.js';\nimport { kickOutbox } from '../jobs/kick.js';\nexport default [userClient, kickOutbox];\n`,
    'worker/index.js': `import publicRoutes from './routes/public.js';\nimport checkout from './routes/checkout.js';\nimport me from './routes/me.js';\nexport default [publicRoutes, checkout, me];\n`,
    // Tests are excluded, even when they break every rule
    'worker/routes/me.test.js': `import { systemClient } from '../lib/supabase.js';\nconst k = 'SUPABASE_SERVICE_ROLE_KEY';\n`,
    'worker/test/legacy.js': `const k = env.SUPABASE_SERVICE_ROLE_KEY;\n`,
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** Run the guard as CI does and return { code, output }. */
function runCli(root) {
  const r = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { code: r.status, output: r.stdout + r.stderr };
}

/** @param {Record<string, string>} extra @param {RegExp} expected */
function assertFails(extra, expected) {
  const root = fixture(extra);
  try {
    const problems = checkSystemClient(root);
    assert.ok(problems.some((p) => expected.test(p)), `expected a problem matching ${expected}, got:\n${problems.join('\n')}`);
    const { code, output } = runCli(root);
    assert.equal(code, 1);
    assert.match(output, expected);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('passes on a repo that follows the rules', () => {
  const root = fixture();
  try {
    assert.deepEqual(checkSystemClient(root), []);
    const { code, output } = runCli(root);
    assert.equal(code, 0);
    assert.match(output, /ok/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('passes on this repository', () => {
  const repo = join(dirname(SCRIPT), '..');
  assert.deepEqual(checkSystemClient(repo), []);
});

test('fails on a named systemClient import outside the allowlist', () => {
  assertFails({ 'worker/routes/me.js': `import { systemClient } from '../lib/supabase.js';\n` }, /worker\/routes\/me\.js: imports systemClient/);
});

test('fails on an aliased systemClient import', () => {
  assertFails({ 'worker/routes/me.js': `import { userClient, systemClient as s } from '../lib/supabase.js';\n` }, /worker\/routes\/me\.js: imports systemClient/);
});

test('fails on a namespace import of lib/supabase.js', () => {
  assertFails({ 'worker/routes/me.js': `import * as supa from '../lib/supabase.js';\n` }, /worker\/routes\/me\.js: imports systemClient/);
});

test('fails on a multi-line import without the .js extension', () => {
  assertFails({ 'worker/routes/me.js': `import {\n  userClient,\n  systemClient,\n} from '../lib/supabase';\n` }, /worker\/routes\/me\.js: imports systemClient/);
});

test('fails on a dynamic import of lib/supabase.js', () => {
  assertFails({ 'worker/routes/me.js': `export const f = () => import('../lib/supabase.js');\n` }, /worker\/routes\/me\.js: imports systemClient/);
});

test('fails on a re-export of systemClient', () => {
  assertFails({ 'worker/lib/db.js': `export { systemClient } from './supabase.js';\n` }, /worker\/lib\/db\.js: imports systemClient/);
});

test('fails on export * from lib/supabase.js', () => {
  assertFails({ 'worker/lib/db.js': `export * from './supabase.js';\n` }, /worker\/lib\/db\.js: imports systemClient/);
});

test('fails when a non-allowlisted module imports an allowlisted route', () => {
  assertFails({ 'worker/routes/me.js': `import publicRoutes from './public.js';\nexport default publicRoutes;\n` }, /worker\/routes\/me\.js: imports worker\/routes\/public\.js/);
});

test('fails when a non-allowlisted module imports a job other than kick.js', () => {
  assertFails({ 'worker/routes/me.js': `import { drain } from '../jobs/outbox.js';\n` }, /worker\/routes\/me\.js: imports worker\/jobs\/outbox\.js/);
});

test('ignores imports in comments', () => {
  const root = fixture({ 'worker/routes/me.js': `// import { systemClient } from '../lib/supabase.js';\n/* import * as s from '../lib/supabase.js'; */\nexport default 1;\n` });
  try {
    assert.deepEqual(checkSystemClient(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sees imports that follow a "/*" inside a line comment or a string', () => {
  assertFails(
    { 'worker/routes/me.js': `// Only /api/* requests reach this code\nimport { systemClient } from '../lib/supabase.js';\n/** doc */\nexport default systemClient;\n` },
    /worker\/routes\/me\.js/,
  );
  assertFails(
    { 'worker/routes/me.js': `const glob = '/api/*';\nimport { systemClient } from '../lib/supabase.js';\n/** doc */\nexport default [glob, systemClient];\n` },
    /worker\/routes\/me\.js/,
  );
});

test('sees a dynamic import written with a template literal', () => {
  assertFails({ 'worker/routes/me.js': 'export const load = () => import(`../jobs/outbox.js`);\n' }, /worker\/routes\/me\.js: imports worker\/jobs\/outbox\.js/);
});

test('fails when a worker file mentions SUPABASE_SERVICE_ROLE_KEY', () => {
  assertFails({ 'worker/payfast.js': `export const k = (env) => env.SUPABASE_SERVICE_ROLE_KEY;\n` }, /worker\/payfast\.js: mentions the legacy key SUPABASE_SERVICE_ROLE_KEY/);
});

test('fails when a worker file mentions SUPABASE_ANON_KEY, even in a comment', () => {
  assertFails({ 'worker/email.js': `// falls back to SUPABASE_ANON_KEY\nexport {};\n` }, /worker\/email\.js: mentions the legacy key SUPABASE_ANON_KEY/);
});

test('fails when code outside lib/supabase.js reads SUPABASE_SECRET_KEY', () => {
  assertFails({ 'worker/routes/public.js': `export default (env) => env.SUPABASE_SECRET_KEY;\n` }, /worker\/routes\/public\.js: reads SUPABASE_SECRET_KEY/);
});
