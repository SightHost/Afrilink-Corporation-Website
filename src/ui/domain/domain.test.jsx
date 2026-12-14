// QrCode, TicketPass and StatusPill (INV-9, INV-13, INV-14, INV-15; E01-REQ-15).
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import QRCode from 'qrcode';
import { QrCode, StatusPill, TicketPass, ticketQrValue } from '../index.js';

afterEach(cleanup);

HTMLCanvasElement.prototype.getContext = () => null;

/** @param {Element} node */
async function axeViolations(node) {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const ID = '33333333-3333-4333-8333-333333333333';

/** @param {Partial<import('./TicketPass.jsx').PassTicket>} [o] */
const ticket = (o = {}) => ({
  id: ID,
  state: /** @type {const} */ ('active'),
  holderName: 'Thandi Mokoena',
  checkedInAt: null,
  ticketType: 'Early-bird delegate',
  // 07:00 UTC is 09:00 SAST; the suite runs with TZ=UTC, so this proves the zone
  event: { title: 'Afrilink Summit 2027', startsAt: '2027-03-14T07:00:00Z', endsAt: null, venue: 'Sandton Convention Centre', city: 'Johannesburg' },
  ...o,
});

describe('QrCode (INV-9)', () => {
  it('renders an SVG of exactly AFRILINK-TICKET:<uuid>, labelled as an image', async () => {
    const { container } = render(<QrCode value={ticketQrValue(ID)} label="QR code for ticket" />);
    const img = screen.getByRole('img', { name: 'QR code for ticket' });
    expect(img.getAttribute('data-qr-value')).toBe(`AFRILINK-TICKET:${ID}`);
    expect(img.querySelector('svg')).toBeTruthy();
    const expected = await QRCode.toString(`AFRILINK-TICKET:${ID}`, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
    const pathOf = (/** @type {ParentNode} */ n) => n.querySelector('path[stroke]')?.getAttribute('d');
    expect(pathOf(img)).toBe(pathOf(new DOMParser().parseFromString(expected, 'image/svg+xml')));
    expect(pathOf(img)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('ticketQrValue lower-cases the id', () => {
    expect(ticketQrValue('EEEEEEEE-0000-4000-8000-000000000001')).toBe('AFRILINK-TICKET:eeeeeeee-0000-4000-8000-000000000001');
  });

  it.each([
    ['a name', 'AFRILINK-TICKET:Thandi Mokoena'],
    ['an email', 'thandi@example.com'],
    ['a URL', `https://afrilinkcorp.co.za/events/ticket/?id=${ID}`],
    ['extra data after the id', `AFRILINK-TICKET:${ID};thandi@example.com`],
    ['an upper-case id', 'AFRILINK-TICKET:EEEEEEEE-0000-4000-8000-000000000001'],
  ])('throws for %s', (_label, value) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<QrCode value={value} label="QR" />)).toThrow(/AFRILINK-TICKET/);
    vi.restoreAllMocks();
  });

  it('requires a text label (INV-14)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<QrCode value={ticketQrValue(ID)} label="" />)).toThrow(/label/);
    vi.restoreAllMocks();
  });
});

describe('StatusPill (kind ticket)', () => {
  it.each([
    ['active', 'Valid', 'bg-status-success-bg'],
    ['checked_in', 'Checked in', 'bg-status-info-bg'],
    ['void', 'Void', 'bg-status-neutral-bg'],
  ])('%s → "%s" in words, with a dot', (state, words, tone) => {
    render(<StatusPill kind="ticket" state={state} />);
    const pill = screen.getByText(words);
    expect(pill.className).toContain(tone);
    expect(pill.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });

  it('throws for an unknown state instead of guessing words', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<StatusPill kind="ticket" state="lost" />)).toThrow(/unknown ticket state/);
    vi.restoreAllMocks();
  });
});

describe('TicketPass', () => {
  it('shows event, SAST date and time, venue, ticket type, holder, status words and the QR with the id under it', async () => {
    const { container } = render(<TicketPass ticket={ticket()} printable action={<span>Open ticket</span>} />);
    const pass = screen.getByRole('article', { name: 'Afrilink Summit 2027' });
    expect(within(pass).getByText('Sunday, 14 March 2027, 09:00 SAST')).toBeTruthy();
    expect(within(pass).getByText('Sandton Convention Centre, Johannesburg')).toBeTruthy();
    expect(within(pass).getByText('Early-bird delegate')).toBeTruthy();
    expect(within(pass).getByText('Thandi Mokoena')).toBeTruthy();
    expect(within(pass).getByText('Valid')).toBeTruthy();
    expect(within(pass).getByRole('img', { name: 'Afrilink' }).getAttribute('src')).toBe('/brand/logo-dark-bg.svg');
    const qr = within(pass).getByRole('img', { name: `QR code for ticket ${ID}` });
    expect(qr.getAttribute('data-qr-value')).toBe(`AFRILINK-TICKET:${ID}`);
    expect(qr.className).toContain('print:!w-[40mm]');
    expect(within(pass).getByText(ID)).toBeTruthy();
    expect(within(pass).getByText('Open ticket').parentElement?.className).toContain('print:hidden');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('a void ticket shows no QR and says so', async () => {
    const { container } = render(<TicketPass ticket={ticket({ state: 'void' })} />);
    expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull();
    expect(screen.getByText('This ticket is void.')).toBeTruthy();
    expect(screen.getByText('Void')).toBeTruthy();
    expect(screen.getByText(ID)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('a checked-in ticket keeps its QR and says "Checked in"', () => {
    render(<TicketPass ticket={ticket({ state: 'checked_in', checkedInAt: '2027-03-14T06:42:00Z' })} />);
    expect(screen.getByText('Checked in')).toBeTruthy();
    expect(screen.getByRole('img', { name: /QR code/ })).toBeTruthy();
  });

  it('the QR carries no name or email (INV-9)', () => {
    render(<TicketPass ticket={ticket({ holderName: 'thandi@example.com' })} />);
    expect(screen.getByRole('img', { name: /QR code/ }).getAttribute('data-qr-value')).toBe(`AFRILINK-TICKET:${ID}`);
  });
});
