// Stepper (EXPERIENCE.md "Stepper"; INV-14).
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { Stepper } from '../index.js';

afterEach(cleanup);

HTMLCanvasElement.prototype.getContext = () => null;

/** @param {Element} node */
async function axeViolations(node) {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const steps = [
  { id: 'tickets', label: 'Tickets' },
  { id: 'delegates', label: 'Delegates' },
  { id: 'details', label: 'Your details' },
  { id: 'review', label: 'Review and pay' },
];

describe('Stepper', () => {
  it.each(['responsive', 'horizontal', 'compact'])('%s: one ordered list, exactly one aria-current="step"', async (variant) => {
    const { container } = render(<Stepper steps={steps} currentId="delegates" completedIds={['tickets']} variant={/** @type {any} */ (variant)} />);
    const list = screen.getByRole('list', { name: 'Checkout progress' });
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    const current = container.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('Delegates');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('states done and current in words, not colour alone', () => {
    render(<Stepper steps={steps} currentId="delegates" completedIds={['tickets']} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0].textContent).toContain('Tickets (completed)');
    expect(items[1].textContent).toContain('Delegates (current)');
    expect(items[2].textContent).not.toMatch(/completed|current/);
    expect(items[0].querySelector('.bg-action-secondary.text-on-action-secondary')).toBeTruthy();
    expect(items[1].querySelector('.bg-action-primary.text-on-action-primary')).toBeTruthy();
    expect(items[2].querySelector('.border-border-input.text-text-muted')).toBeTruthy();
  });

  it('shows the compact line "Step 2 of 4 · Delegates" (hidden from assistive tech; the list carries it)', () => {
    render(<Stepper steps={steps} currentId="delegates" completedIds={['tickets']} />);
    const line = screen.getByText('Step 2 of 4 · Delegates');
    expect(line.getAttribute('aria-hidden')).toBe('true');
    expect(line.className).toContain('md:hidden');
  });

  it('horizontal variant renders no compact line', () => {
    render(<Stepper steps={steps} currentId="delegates" variant="horizontal" />);
    expect(screen.queryByText('Step 2 of 4 · Delegates')).toBeNull();
  });

  it('only completed steps are pressable, and only with onStepPress', async () => {
    const onStepPress = vi.fn();
    const { container, rerender } = render(<Stepper steps={steps} currentId="details" completedIds={['tickets', 'delegates']} onStepPress={onStepPress} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Tickets (completed)' }));
    expect(onStepPress).toHaveBeenCalledWith('tickets');
    expect(screen.queryByRole('button', { name: /Your details/ })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    rerender(<Stepper steps={steps} currentId="details" completedIds={['tickets', 'delegates']} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('accepts its own list label', () => {
    render(<Stepper steps={steps} currentId="tickets" aria-label="Booking progress" />);
    expect(screen.getByRole('list', { name: 'Booking progress' })).toBeTruthy();
  });
});
