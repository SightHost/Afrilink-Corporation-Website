// node:test cases for the Supabase Auth email templates and auth config
// (E01-REQ-02, AD-5). Sign-in emails carry a 6-digit code and no link, so an
// email security scanner cannot use the sign-in up before the person does.
// Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = join(ROOT, 'supabase', 'templates');
const CONFIG = join(ROOT, 'supabase', 'config.jsonc');

/**
 * JSONC → JSON: drop // and /* *\/ comments and trailing commas, leaving
 * string contents (which hold "https://" and "pg-functions://") alone.
 * @param {string} src
 */
export function parseJsonc(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (ch === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i + 2) + 2;
    } else if (ch === ',') {
      let j = i + 1;
      while (j < src.length && /\s/.test(src[j])) j++;
      // A comma before a closing bracket, possibly with comments between
      const rest = src.slice(j).replace(/^(\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/))*\s*/, '');
      if (rest[0] === '}' || rest[0] === ']') i++;
      else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return JSON.parse(out);
}

const templateFiles = readdirSync(TEMPLATES).filter((f) => f.endsWith('.html'));

/** Every Supabase Auth email that can carry a sign-in link by default (AD-5). */
const TEMPLATE_KEYS = ['confirmation', 'magic_link', 'recovery', 'email_change', 'invite', 'reauthentication'];
const config = parseJsonc(readFileSync(CONFIG, 'utf8'));

test('parseJsonc keeps // inside strings and drops trailing commas', () => {
  assert.deepEqual(parseJsonc('{ "a": "https://x", // c\n "b": [1, 2,], /* d */ }'), { a: 'https://x', b: [1, 2] });
});

test('there is one template file per Auth email', () => {
  assert.ok(templateFiles.length >= TEMPLATE_KEYS.length, `expected templates in ${TEMPLATES}`);
});

for (const file of templateFiles) {
  const html = readFileSync(join(TEMPLATES, file), 'utf8');

  test(`${file} shows the 6-digit code ({{ .Token }})`, () => {
    assert.match(html, /\{\{\s*\.Token\s*\}\}/);
  });

  test(`${file} contains no link of any kind`, () => {
    for (const banned of [/href/i, /http/i, /ConfirmationURL/, /TokenHash/, /RedirectTo/, /SiteURL/]) {
      assert.doesNotMatch(html, banned, `${file} must not contain ${banned}`);
    }
  });
}

test('config.jsonc: email codes are 6 digits and expire in 10 minutes', () => {
  assert.equal(config.auth.email.otp_length, 6);
  assert.equal(config.auth.email.otp_expiry, 600);
});

test('config.jsonc: an email address must be confirmed before it signs in', () => {
  assert.equal(config.auth.email.enable_confirmations, true);
  for (const env of ['staging', 'production']) {
    assert.notEqual(config.remotes[env].auth.email?.enable_confirmations, false, `${env} keeps confirmations on`);
  }
});

test('config.jsonc: the committed config does not require a local signing key file', () => {
  assert.equal(config.auth.signing_keys_path, undefined);
});

test('config.jsonc: all six Auth email templates point at files in supabase/templates', () => {
  const templates = config.auth.email.template ?? {};
  for (const name of TEMPLATE_KEYS) {
    assert.ok(templates[name], `auth.email.template.${name} is set`);
    assert.ok(templates[name].subject, `${name} has a subject`);
  }
  for (const [name, t] of Object.entries(templates)) {
    const path = String(t.content_path ?? '');
    assert.ok(TEMPLATE_KEYS.includes(name), `${name} is a known Auth template`);
    assert.match(path, /^\.\/supabase\/templates\/[^/]+\.html$/, `${name} content_path is a template file`);
    assert.ok(existsSync(join(ROOT, path)), `${name} → ${path} exists`);
  }
});

test('config.jsonc: every template file is used by a template entry', () => {
  const used = new Set(Object.values(config.auth.email.template ?? {}).map((t) => String(t.content_path).split('/').pop()));
  for (const file of templateFiles) assert.ok(used.has(file), `${file} is referenced from config.jsonc`);
});

test('config.jsonc: Turnstile captcha and the access-token hook are on', () => {
  assert.deepEqual({ enabled: config.auth.captcha.enabled, provider: config.auth.captcha.provider }, { enabled: true, provider: 'turnstile' });
  assert.deepEqual(config.auth.hook.custom_access_token, {
    enabled: true,
    uri: 'pg-functions://postgres/public/custom_access_token_hook',
  });
});

test('config.jsonc: staging and production use Resend SMTP and a captcha secret from env()', () => {
  for (const env of ['staging', 'production']) {
    const auth = config.remotes[env].auth;
    assert.equal(auth.captcha.secret, 'env(SUPABASE_AUTH_CAPTCHA_SECRET)', `${env} captcha secret`);
    assert.ok(auth.rate_limit?.email_sent >= 30, `${env} allows real sign-in volume (not the local 2 an hour)`);
    assert.deepEqual(
      { host: auth.email.smtp.host, port: auth.email.smtp.port, user: auth.email.smtp.user, pass: auth.email.smtp.pass },
      { host: 'smtp.resend.com', port: 465, user: 'resend', pass: 'env(RESEND_API_KEY)' },
      `${env} SMTP`
    );
  }
});
