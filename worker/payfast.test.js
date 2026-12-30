// PayFast helpers: CIDR ranges, exact cents parsing (INV-17), fee sign.
import { describe, expect, it } from 'vitest';
import { DEFAULT_ITN_SOURCE_RANGES, feeCents, ipInCidr, itnSourceRanges, parseCents } from './payfast.js';

describe('ipInCidr', () => {
  it.each([
    ['197.97.145.144', '197.97.145.144/28', true],
    ['197.97.145.159', '197.97.145.144/28', true],
    ['197.97.145.160', '197.97.145.144/28', false],
    ['144.126.193.139', '144.126.193.139/32', true],
    ['13.245.74.255', '13.245.74.0/24', true],
    ['203.0.113.9', '13.245.74.0/24', false],
    ['not-an-ip', '13.245.74.0/24', false],
    ['2001:db8::1', '13.245.74.0/24', false],
    ['10.0.0.1', '0.0.0.0/0', true],
    ['203.0.113.9', '197.97.145.144/', false],
    ['203.0.113.9', '197.97.145.144/ ', false],
    ['203.0.113.9', '197.97.145.144/x', false],
    ['203.0.113.9', '197.97.145.144/28/1', false],
  ])('%s in %s → %s', (ip, cidr, expected) => {
    expect(ipInCidr(ip, cidr)).toBe(expected);
  });

  it('uses PAYFAST_ITN_SOURCE_RANGES when set, else the published list', () => {
    expect(itnSourceRanges({})).toEqual(DEFAULT_ITN_SOURCE_RANGES);
    expect(itnSourceRanges({ PAYFAST_ITN_SOURCE_RANGES: ' 10.0.0.0/8, 192.0.2.0/24 ' })).toEqual(['10.0.0.0/8', '192.0.2.0/24']);
  });
});

describe('parseCents and feeCents', () => {
  it.each([
    ['700.00', 70000],
    ['7', 700],
    ['7.5', 750],
    ['3500.05', 350005],
    ['-16.10', -1610],
    ['1e3', null],
    ['7.005', null],
    ['', null],
  ])('parseCents(%j) → %s', (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it('turns PayFast amount_fee into positive fee cents', () => {
    expect(feeCents('-16.10')).toBe(1610);
    expect(feeCents(null)).toBe(0);
    expect(feeCents('junk')).toBe(0);
  });
});
