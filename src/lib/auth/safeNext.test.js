// safeNext: only same-site portal paths survive sign-in (open-redirect guard).
import { describe, expect, it } from 'vitest';
import { currentNext, DEFAULT_NEXT, safeNext, signInPath } from './safeNext.js';

describe('safeNext', () => {
  it.each([
    ['/account/', '/account/'],
    ['/account', '/account'],
    ['/admin/', '/admin/'],
    ['/admin/events?tab=2#top', '/admin/events?tab=2#top'],
    ['/checkin/12/scan', '/checkin/12/scan'],
  ])('keeps %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    '',
    'admin/',
    '/events/',
    '/',
    '/administrator',
    '/account/sign-in',
    '/account/sign-in?next=/admin/',
    '//evil.example/admin/',
    '/\\evil.example',
    'https://evil.example/admin/',
    'javascript:alert(1)',
    '/admin/\nx',
    '/admin/\tx',
    '/admin/../events/',
    `/admin/${'a'.repeat(600)}`,
  ])('refuses %j', (input) => {
    expect(safeNext(input)).toBe(DEFAULT_NEXT);
  });
});

describe('currentNext and signInPath', () => {
  it('strips the site base and keeps search and hash', () => {
    expect(currentNext('', { pathname: '/admin/x', search: '?a=1', hash: '#h' })).toBe('/admin/x?a=1#h');
    expect(currentNext('/site', { pathname: '/site/checkin/', search: '', hash: '' })).toBe('/checkin/');
  });

  it('builds the sign-in path with an encoded, safe next', () => {
    expect(signInPath('/admin/')).toBe('/account/sign-in?next=%2Fadmin%2F');
    expect(signInPath('https://evil.example')).toBe('/account/sign-in?next=%2Faccount%2F');
  });
});
