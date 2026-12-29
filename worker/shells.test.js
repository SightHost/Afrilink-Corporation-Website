// Worker tests for the portal app shells (F0-REQ-18, AD-22). ASSETS is a fake
// static build: a few files keyed by path, 404 for anything else, and a 307
// to the trailing-slash URL for directories (html_handling auto-trailing-slash).
import { describe, expect, it } from 'vitest';
import worker from './index.js';
import { env } from './test/fake-backend.js';
import { makeRequest } from './test/helpers.js';

const FILES = {
  '/account/': '<!doctype html><title>account shell</title>',
  '/admin/': '<!doctype html><title>console shell</title>',
  '/checkin/': '<!doctype html><title>checkin shell</title>',
  '/admin/robots.txt': 'asset under admin',
  '/about/': '<!doctype html><title>about</title>',
};
const DIRS = ['/account', '/admin', '/checkin', '/about'];

function fakeAssets() {
  /** @type {string[]} */
  const seen = [];
  return {
    seen,
    /** @param {Request} req */
    async fetch(req) {
      const { pathname } = new URL(req.url);
      seen.push(`${req.method} ${pathname}`);
      if (DIRS.includes(pathname)) return new Response(null, { status: 307, headers: { location: `${pathname}/` } });
      if (pathname in FILES) {
        if (req.headers.get('if-none-match') === '"v1"') return new Response(null, { status: 304, headers: { etag: '"v1"' } });
        if (req.headers.has('range')) return new Response(FILES[pathname].slice(0, 5), { status: 206, headers: { 'content-range': 'bytes 0-4/*' } });
        const type = pathname.endsWith('.txt') ? 'text/plain' : 'text/html; charset=utf-8';
        return new Response(req.method === 'HEAD' ? null : FILES[pathname], { status: 200, headers: { 'content-type': type } });
      }
      return new Response('not found', { status: 404 });
    },
  };
}

/** @param {string} path @param {string} [method] @param {Record<string, string>} [headers] */
async function get(path, method = 'GET', headers = {}) {
  const ASSETS = fakeAssets();
  const res = await worker.fetch(makeRequest({ method, path, headers }), { ...env, ASSETS });
  return { res, text: await res.text(), seen: ASSETS.seen };
}

describe('portal deep links (F0-REQ-18)', () => {
  it.each([
    ['/admin/events/123', 'console shell'],
    ['/account/x', 'account shell'],
    ['/checkin/x', 'checkin shell'],
    ['/account/orders/9/invoice', 'account shell'],
  ])('GET %s returns that app\'s shell with 200', async (path, title) => {
    const { res, text } = await get(path);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(text).toContain(title);
  });

  it('marks the shell served for a deep link noindex', async () => {
    const { res } = await get('/admin/events/123');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('HEAD on a deep link answers 200 like GET', async () => {
    const { res } = await get('/admin/events/123', 'HEAD');
    expect(res.status).toBe(200);
  });

  it('a revalidating reload of a deep link passes the shell 304 through', async () => {
    const { res } = await get('/admin/events/123', 'GET', { 'if-none-match': '"v1"' });
    expect(res.status).toBe(304);
    expect(res.headers.get('etag')).toBe('"v1"');
  });

  it('a ranged deep-link request gets the whole shell with 200', async () => {
    const { res, text } = await get('/account/x', 'GET', { range: 'bytes=0-4', 'if-range': '"v1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-range')).toBeNull();
    expect(text).toBe('<!doctype html><title>account shell</title>');
  });

  it('GET /admin/ serves the shell asset itself', async () => {
    const { res, text, seen } = await get('/admin/');
    expect(res.status).toBe(200);
    expect(text).toContain('console shell');
    expect(seen).toEqual(['GET /admin/']);
  });

  it('a real asset under an app path is served unchanged', async () => {
    const { res, text } = await get('/admin/robots.txt');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain');
    expect(text).toBe('asset under admin');
  });

  it('GET /admin (no slash) keeps the asset redirect', async () => {
    const { res } = await get('/admin');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('/admin/');
  });

  it('a POST under an app path is not given the shell', async () => {
    const { res } = await get('/admin/events', 'POST');
    expect(res.status).toBe(404);
  });
});

describe('other paths are unchanged', () => {
  it('GET /about/ falls through to the asset', async () => {
    const { res, text } = await get('/about/');
    expect(res.status).toBe(200);
    expect(text).toContain('about');
  });

  it('an unknown page outside the app paths stays a 404 from ASSETS', async () => {
    const { res, text } = await get('/nope/deep');
    expect(res.status).toBe(404);
    expect(text).toBe('not found');
  });

  it('GET /api/nope keeps the 404 JSON envelope', async () => {
    const { res, text } = await get('/api/nope');
    expect(res.status).toBe(404);
    expect(JSON.parse(text)).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('a path that only starts with an app name is not an app path', async () => {
    const { res } = await get('/administration/x');
    expect(res.status).toBe(404);
  });
});
