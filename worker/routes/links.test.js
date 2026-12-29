// /api/links/:purpose/:id (F0-REQ-22, AD-12, AD-14): HMAC-signed email links.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index.js';
import { signLink } from '../lib/signed-link.js';
import { createBackend, env } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

const ID = '77777777-7777-4777-8777-777777777777';
const sign = (opts) => signLink(env.LINK_SIGNING_SECRET, { purpose: 'documents', id: ID, ...opts });
const call = (path, method = 'GET') => run(worker, createBackend(), { method, path });

const NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Not found' } };
const INVALID = { error: { code: 'LINK_INVALID', message: 'This link is not valid.' } };
const EXPIRED = { error: { code: 'LINK_EXPIRED', message: 'This link has expired.' } };

describe('GET and POST /api/links/:purpose/:id', () => {
  it.each(['GET', 'POST'])('%s with a valid unsubscribe link reaches the handler registry, which has no handler yet: 404', async (method) => {
    const r = await call(await sign({ purpose: 'unsubscribe' }), method);
    expect(r.status).toBe(404);
    expect(r.json).toEqual(NOT_FOUND);
  });

  it('answers 404 for a valid documents link whose document has no stored PDF', async () => {
    const r = await call(await sign());
    expect(r.status).toBe(404);
    expect(r.json).toEqual(NOT_FOUND);
  });

  it('answers 404 for an unknown purpose, even when correctly signed', async () => {
    const r = await call(await sign({ purpose: 'invoices' }));
    expect(r.status).toBe(404);
    expect(r.json).toEqual(NOT_FOUND);
  });

  it('rejects a tampered signature with 403 LINK_INVALID', async () => {
    const url = await sign();
    const sig = new URL(url, 'https://x').searchParams.get('sig');
    const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
    const r = await call(url.replace(sig, flipped));
    expect(r.status).toBe(403);
    expect(r.json).toEqual(INVALID);
  });

  it('rejects a link signed for another purpose (no replay across link types)', async () => {
    const url = await sign({ purpose: 'unsubscribe' });
    const r = await call(url.replace('/unsubscribe/', '/documents/'));
    expect(r.status).toBe(403);
    expect(r.json).toEqual(INVALID);
  });

  it('rejects a link for another id', async () => {
    const url = await sign();
    const r = await call(url.replace(ID, '88888888-8888-4888-8888-888888888888'));
    expect(r.status).toBe(403);
    expect(r.json).toEqual(INVALID);
  });

  it('rejects a moved expiry as invalid, not expired', async () => {
    const url = await sign();
    const exp = new URL(url, 'https://x').searchParams.get('exp');
    const r = await call(url.replace(`exp=${exp}`, `exp=${Number(exp) + 1}`));
    expect(r.status).toBe(403);
    expect(r.json).toEqual(INVALID);
  });

  it.each([
    ['missing exp and sig', `/api/links/documents/${ID}`],
    ['a malformed exp', `/api/links/documents/${ID}?exp=abc&sig=AAAA`],
    ['a malformed sig', `/api/links/documents/${ID}?exp=9999999999&sig=***`],
  ])('rejects %s with 403 LINK_INVALID', async (_label, path) => {
    const r = await call(path);
    expect(r.status).toBe(403);
    expect(r.json).toEqual(INVALID);
  });

  it('rejects a correctly signed link past its expiry with 403 LINK_EXPIRED', async () => {
    const url = await sign({ ttlSeconds: 60, now: Date.now() - 2 * 60 * 1000 });
    const r = await call(url);
    expect(r.status).toBe(403);
    expect(r.json).toEqual(EXPIRED);
  });

  it('returns 500 INTERNAL when LINK_SIGNING_SECRET is not configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await run(worker, createBackend(), { method: 'GET', path: await sign() }, { LINK_SIGNING_SECRET: undefined });
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
  });
});
