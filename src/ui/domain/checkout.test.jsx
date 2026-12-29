// Checkout building blocks (E02; EXPERIENCE.md "Domain components", INV-10, INV-14).
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import {
  CONSENT_WORDING,
  CONSENT_WORDING_VERSION,
  ConsentField,
  DelegateFields,
  DocumentLink,
  formatFileSize,
  HoldTimer,
  Money,
  NumberField,
  OrderSummary,
  PayFastButton,
  RadioGroup,
  StatusPill,
  TicketTypeOption,
} from '../index.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

HTMLCanvasElement.prototype.getContext = () => null;

/** @param {Element} node */
async function axeViolations(node) {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

describe('Money', () => {
  it('renders en-ZA ZAR in tabular figures; large uses title type', async () => {
    const { container } = render(
      <p>
        <Money cents={700000} /> <Money cents={-45000} size="large" />
      </p>,
    );
    expect(screen.getByText('R 7 000,00').className).toContain('tabular-nums');
    const large = screen.getByText('\u2212R 450,00');
    expect(large.className).toContain('text-title');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('NumberField', () => {
  function Harness({ initial = 1, min = 1, max = 4 }) {
    const [n, setN] = useState(initial);
    return <NumberField label="Tickets" value={n} onChange={setN} min={min} max={max} />;
  }

  it('has a visible label, 44px "Fewer" / "More" buttons and steps within min..max', async () => {
    const { container } = render(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Tickets' });
    expect(input.getAttribute('value')).toBe('1');
    expect(input.className).toContain('text-body-app');
    const more = screen.getByRole('button', { name: /^More/ });
    const fewer = screen.getByRole('button', { name: /^Fewer/ });
    expect(more.className).toContain('h-11');
    expect(more.className).toContain('w-11');
    expect(fewer.hasAttribute('disabled') || fewer.getAttribute('aria-disabled') === 'true').toBe(true);
    for (let i = 0; i < 5; i++) fireEvent.click(more);
    expect(screen.getByRole('textbox', { name: 'Tickets' }).getAttribute('value')).toBe('4');
    expect(more.hasAttribute('disabled') || more.getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.click(fewer);
    expect(screen.getByRole('textbox', { name: 'Tickets' }).getAttribute('value')).toBe('3');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('clamps a typed value to max on blur', () => {
    const onChange = vi.fn();
    render(<NumberField label="Tickets" value={2} onChange={onChange} min={1} max={4} />);
    const input = screen.getByRole('textbox', { name: 'Tickets' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(4);
  });
});

describe('HoldTimer', () => {
  const START = Date.parse('2027-01-10T08:00:00Z');
  const EXPIRES = new Date(START + 30 * 60 * 1000).toISOString();

  function setup(expiresAt = EXPIRES) {
    vi.useFakeTimers();
    let t = START;
    const onExpire = vi.fn();
    const utils = render(<HoldTimer expiresAt={expiresAt} onExpire={onExpire} now={() => t} />);
    const seen = /** @type {string[]} */ ([]);
    const status = () => /** @type {HTMLElement} */ (screen.getByRole('status'));
    /** @param {number} seconds */
    const tick = (seconds) => {
      for (let i = 0; i < seconds; i++) {
        t += 1000;
        act(() => {
          vi.advanceTimersByTime(1000);
        });
        const text = status().textContent ?? '';
        if (text && seen[seen.length - 1] !== text) seen.push(text);
      }
    };
    const badge = () => /** @type {HTMLElement} */ (screen.getByText(/Seats held for/));
    return { ...utils, onExpire, tick, seen, status, badge };
  }

  it('counts down from "Seats held for 30:00" in a neutral badge with a clock', async () => {
    const { container, tick, badge, status } = setup();
    expect(badge().textContent).toBe('Seats held for 30:00');
    expect(badge().className).toContain('bg-status-neutral-bg');
    expect(badge().querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(badge().closest('[aria-live]')).toBeNull();
    expect(status().textContent).toBe('');
    tick(1);
    expect(badge().textContent).toBe('Seats held for 29:59');
    vi.useRealTimers();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('turns warning at 5:00, announces only at 5 minutes and at expiry, calls onExpire once', () => {
    const { tick, badge, seen, onExpire } = setup();
    tick(25 * 60 - 1);
    expect(badge().textContent).toBe('Seats held for 05:01');
    expect(badge().className).toContain('bg-status-neutral-bg');
    expect(seen).toEqual([]);
    tick(1);
    expect(badge().textContent).toBe('Seats held for 05:00');
    expect(badge().className).toContain('bg-status-warning-bg');
    expect(seen).toEqual(['5 minutes left to finish your booking.']);
    tick(5 * 60);
    expect(badge().textContent).toBe('Seats held for 00:00');
    expect(seen).toEqual(['5 minutes left to finish your booking.', 'Your seats were released.']);
    expect(onExpire).toHaveBeenCalledTimes(1);
    tick(10);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(2);
  }, 20_000); // steps through ~30 minutes of fake time; slow under full-suite load

  it('calls onExpire once when mounted already expired', () => {
    const { onExpire, badge, tick } = setup(new Date(START - 1000).toISOString());
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(badge().textContent).toBe('Seats held for 00:00');
    tick(3);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('clears its interval on unmount', () => {
    const { unmount } = setup();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('OrderSummary', () => {
  it('lists lines, VAT included and the total, with no fee row', async () => {
    const { container } = render(
      <OrderSummary lines={[{ label: 'Early-bird delegate', qty: 2, unitCents: 350000, totalCents: 700000 }]} vatCents={91304} totalCents={700000} mode="checkout" />,
    );
    const summary = screen.getByRole('region', { name: 'Order summary' });
    const dl = /** @type {HTMLElement} */ (summary.querySelector('dl'));
    expect(within(dl).getByText(/2 × Early-bird delegate/)).toBeTruthy();
    expect(within(dl).getByText('R 3 500,00 each')).toBeTruthy();
    expect(within(dl).getByText('VAT included').tagName).toBe('DT');
    expect(within(dl).getByText('R 913,04')).toBeTruthy();
    const totalTerm = within(dl).getByText('Total');
    const totalValue = /** @type {HTMLElement} */ (totalTerm.nextElementSibling);
    expect(totalValue.tagName).toBe('DD');
    expect(totalValue.textContent).toBe('R 7 000,00');
    expect(within(totalValue).getByText('R 7 000,00').className).toContain('text-title');
    expect(summary.textContent).not.toMatch(/fee/i);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('shows a discount as a negative amount', () => {
    render(<OrderSummary lines={[{ label: 'Delegate', qty: 1, unitCents: 450000, totalCents: 450000 }]} discountCents={45000} vatCents={52826} totalCents={405000} mode="order" />);
    expect(screen.getByText('Discount')).toBeTruthy();
    expect(screen.getByText('\u2212R 450,00')).toBeTruthy();
    expect(screen.getByRole('region').textContent).not.toMatch(/fee/i);
  });
});

describe('StatusPill (kinds ticketType and order)', () => {
  it.each([
    ['ticketType', 'on_sale', 'On sale', 'bg-status-success-bg'],
    ['ticketType', 'early_bird', 'Early-bird', 'bg-status-brand-bg'],
    ['ticketType', 'few_left', 'Few left', 'bg-status-warning-bg'],
    ['ticketType', 'sold_out', 'Sold out', 'bg-status-neutral-bg'],
    ['ticketType', 'sales_closed', 'Sales closed', 'bg-status-neutral-bg'],
    ['ticketType', 'not_yet', 'Not yet on sale', 'bg-status-info-bg'],
    ['order', 'pending', 'Pending', 'bg-status-warning-bg'],
    ['order', 'paid', 'Paid', 'bg-status-success-bg'],
    ['order', 'expired', 'Expired', 'bg-status-neutral-bg'],
    ['order', 'failed', 'Not completed', 'bg-status-neutral-bg'],
  ])('%s %s → "%s"', (kind, state, words, tone) => {
    render(<StatusPill kind={/** @type {any} */ (kind)} state={state} />);
    expect(screen.getByText(words).className).toContain(tone);
  });
});

describe('TicketTypeOption', () => {
  const type = (/** @type {Record<string, any>} */ o = {}) => ({ id: 7, name: 'Delegate', description: 'Full conference access', currentPriceCents: 350000, priceCents: 450000, ...o });

  /** @param {React.ReactNode} children */
  const inGroup = (children) => (
    <RadioGroup label="Ticket type" defaultValue={null}>
      {children}
    </RadioGroup>
  );

  it('is a radio card with name, price, state words and the early-bird deadline in SAST', async () => {
    const { container } = render(inGroup(<TicketTypeOption ticketType={type()} state="early_bird" earlyBirdEndsAt="2027-01-31T21:59:00Z" />));
    const radio = screen.getByRole('radio', { name: /Delegate/ });
    expect(radio.getAttribute('value')).toBe('7');
    expect(radio.hasAttribute('disabled')).toBe(false);
    expect(screen.getByText('Early-bird ends 31 Jan 2027, 23:59 SAST')).toBeTruthy();
    expect(screen.getByText('Early-bird')).toBeTruthy();
    expect(screen.getByText('R 3 500,00')).toBeTruthy();
    const full = screen.getByText('R 4 500,00');
    expect(full.closest('s')).toBeTruthy();
    const card = /** @type {HTMLElement} */ (container.querySelector('label'));
    expect(card.className).toContain('rounded-card');
    expect(card.className).toContain('data-[selected]:bg-afrilink-orange-tint');
    expect(card.className).not.toMatch(/opacity/);
    fireEvent.click(radio);
    expect(card.getAttribute('data-selected')).toBe('true');
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each(['sold_out', 'sales_closed', 'not_yet'])('%s is disabled and not faded', async (state) => {
    const { container } = render(inGroup(<TicketTypeOption ticketType={type()} state={/** @type {any} */ (state)} />));
    expect(screen.getByRole('radio').hasAttribute('disabled')).toBe(true);
    expect(/** @type {HTMLElement} */ (container.querySelector('label')).className).not.toMatch(/opacity/);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sold out strikes the price and says so in words', () => {
    render(inGroup(<TicketTypeOption ticketType={type()} state="sold_out" />));
    expect(screen.getByText('R 3 500,00').closest('s')).toBeTruthy();
    expect(screen.getByText('Sold out')).toBeTruthy();
  });

  it.each(['on_sale', 'early_bird', 'few_left'])('%s is selectable', (state) => {
    render(inGroup(<TicketTypeOption ticketType={type()} state={/** @type {any} */ (state)} remaining={3} />));
    expect(screen.getByRole('radio').hasAttribute('disabled')).toBe(false);
  });

  it('few left shows "Only N left" in link orange', () => {
    render(inGroup(<TicketTypeOption ticketType={type()} state="few_left" remaining={12} />));
    expect(screen.getByText('Only 12 left').className).toContain('text-text-link');
    expect(screen.getByText('Few left')).toBeTruthy();
  });
});

describe('DelegateFields', () => {
  const empty = { firstName: '', lastName: '', email: '' };

  it('a fieldset with a legend, labelled required inputs with linkable ids and autofill off', async () => {
    const onChange = vi.fn();
    const { container } = render(<DelegateFields index={1} value={empty} onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Delegate 2' }).tagName).toBe('FIELDSET');
    const first = screen.getByRole('textbox', { name: 'First name' });
    const last = screen.getByRole('textbox', { name: 'Last name' });
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(document.getElementById('delegate-1-firstName')).toBe(first);
    expect(document.getElementById('delegate-1-lastName')).toBe(last);
    expect(document.getElementById('delegate-1-email')).toBe(email);
    expect(email.getAttribute('type')).toBe('email');
    for (const el of [first, last, email]) {
      expect(el.hasAttribute('required') || el.getAttribute('aria-required') === 'true').toBe(true);
      expect(el.getAttribute('autocomplete')).toBe('off');
    }
    expect(screen.queryByRole('checkbox', { name: 'This is me' })).toBeNull();
    fireEvent.change(first, { target: { value: 'Sipho' } });
    expect(onChange).toHaveBeenLastCalledWith({ firstName: 'Sipho', lastName: '', email: '' });
    expect(await axeViolations(container)).toEqual([]);
  });

  it('the buyer row says "(you)", uses autofill tokens and offers "This is me"', async () => {
    const onIsBuyerChange = vi.fn();
    const { container, rerender } = render(<DelegateFields index={0} value={empty} onChange={() => {}} onIsBuyerChange={onIsBuyerChange} />);
    const box = screen.getByRole('checkbox', { name: 'This is me' });
    expect(/** @type {HTMLInputElement} */ (box).checked).toBe(false);
    fireEvent.click(box);
    expect(onIsBuyerChange).toHaveBeenCalledWith(true);
    rerender(<DelegateFields index={0} value={empty} onChange={() => {}} isBuyer onIsBuyerChange={onIsBuyerChange} idPrefix="order" />);
    expect(screen.getByRole('group', { name: 'Delegate 1 (you)' })).toBeTruthy();
    expect(document.getElementById('order-0-firstName')?.getAttribute('autocomplete')).toBe('given-name');
    expect(document.getElementById('order-0-lastName')?.getAttribute('autocomplete')).toBe('family-name');
    expect(document.getElementById('order-0-email')?.getAttribute('autocomplete')).toBe('email');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('shows field errors and marks the inputs invalid', async () => {
    const { container } = render(<DelegateFields index={0} value={empty} onChange={() => {}} errors={{ email: 'Enter an email address like name@company.co.za.' }} />);
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter an email address like name@company.co.za.')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('ConsentField (INV-10)', () => {
  it('starts unchecked, carries the exact wording and its version', async () => {
    const onChange = vi.fn();
    const { container } = render(<ConsentField wordingVersion={CONSENT_WORDING_VERSION} checked={false} onChange={onChange} />);
    expect(CONSENT_WORDING).toBe('Email me about future Afrilink events. You can unsubscribe at any time.');
    expect(CONSENT_WORDING_VERSION).toBe('event-invitations-2026-12');
    const box = /** @type {HTMLInputElement} */ (screen.getByRole('checkbox', { name: CONSENT_WORDING }));
    expect(box.checked).toBe(false);
    expect(container.querySelector('[data-wording-version="event-invitations-2026-12"]')).toBeTruthy();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('PayFastButton', () => {
  it('names the amount and the provider, with a lock icon', async () => {
    const onPress = vi.fn();
    const { container } = render(<PayFastButton amountCents={700000} isRedirecting={false} onPress={onPress} />);
    const btn = screen.getByRole('button', { name: 'Pay R 7 000,00 with PayFast' });
    expect(btn.className).toContain('bg-action-primary');
    expect(btn.className).toContain('min-h-control-lg');
    expect(btn.querySelector('svg.lucide-lock')).toBeTruthy();
    fireEvent.click(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('while redirecting it says so and blocks presses', () => {
    const onPress = vi.fn();
    render(<PayFastButton amountCents={700000} isRedirecting onPress={onPress} />);
    const btn = screen.getByRole('button', { name: /Redirecting to PayFast…/ });
    fireEvent.click(btn);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('DocumentLink (EXPERIENCE.md "Document links")', () => {
  it('links to the PDF in a new tab and says what it is and how big', async () => {
    const { container } = render(<DocumentLink href="/api/links/documents/d-1?exp=1&sig=x" label="Tax invoice INV-000123" sizeBytes={48211} />);
    const link = screen.getByRole('link', { name: 'Tax invoice INV-000123 (PDF, 48 kB), opens in a new tab' });
    expect(link.getAttribute('href')).toBe('/api/links/documents/d-1?exp=1&sig=x');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('leaves the size out when it is not known', () => {
    render(<DocumentLink href="/x.pdf" label="Credit note CN-000007" />);
    expect(screen.getByRole('link', { name: 'Credit note CN-000007 (PDF), opens in a new tab' })).toBeTruthy();
  });

  it.each([
    [812, '812 B'],
    [48211, '48 kB'],
    [1_200_000, '1,2 MB'],
    [0, ''],
  ])('formats %i bytes as "%s"', (bytes, text) => {
    expect(formatFileSize(bytes)).toBe(text);
  });
});
