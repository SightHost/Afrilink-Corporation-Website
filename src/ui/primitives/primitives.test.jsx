// Behaviour and accessibility of the src/ui primitives (F0-REQ-16, INV-14).
// axe runs in jsdom for names, roles and ARIA; its colour-contrast rule is off
// because jsdom has no layout (tokens/contrast.test.js covers contrast).
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { Alert, Badge, Button, Card, Checkbox, Dialog, Radio, RadioGroup, Select, Spinner, Textarea, TextInput } from '../index.js';

afterEach(cleanup);

// axe probes canvas for icon ligatures; jsdom has none, and none is needed here.
HTMLCanvasElement.prototype.getContext = () => null;

/** @param {Element} node */
async function axeViolations(node) {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

describe('Button', () => {
  it('calls onPress on click and on Enter', () => {
    const onPress = vi.fn();
    render(<Button onPress={onPress}>Publish event</Button>);
    const btn = screen.getByRole('button', { name: 'Publish event' });
    fireEvent.click(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(btn, { key: 'Enter' });
    fireEvent.keyUp(btn, { key: 'Enter' });
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('maps a legacy onClick to onPress and stops the press reaching a parent', () => {
    const onClick = vi.fn();
    const parent = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={parent}>
        <Button onClick={onClick}>Open</Button>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(onClick.mock.calls[0][0]).toMatchObject({ type: 'press' });
    expect(parent).not.toHaveBeenCalled();
  });

  it('defaults to type="button" and submits its form when type="submit"', () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Plain</Button>
        <Button type="submit">Send enquiry</Button>
      </form>,
    );
    expect(screen.getByRole('button', { name: 'Plain' }).getAttribute('type')).toBe('button');
    fireEvent.click(screen.getByRole('button', { name: 'Send enquiry' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('renders a link with href and keeps target/rel', () => {
    render(
      <Button href="/events" target="_blank" rel="noopener">
        Book tickets
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Book tickets' });
    expect(link.getAttribute('href')).toBe('/events');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
  });

  it('loading shows a spinner, sets aria-busy-like pending state and blocks presses', () => {
    const onPress = vi.fn();
    render(
      <Button loading onPress={onPress}>
        Pay R 9 000,00 with PayFast
      </Button>,
    );
    const btn = screen.getByRole('button', { name: /Pay R/ });
    expect(btn.hasAttribute('data-pending')).toBe(true);
    expect(btn.querySelector('.animate-spin')).not.toBeNull();
    fireEvent.click(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('disabled (legacy prop) blocks presses', () => {
    const onPress = vi.fn();
    render(
      <Button disabled onPress={onPress}>
        Request refund
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Request refund' });
    expect(btn.hasAttribute('disabled')).toBe(true);
    fireEvent.click(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('iconOnly without an aria-label throws in development', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Button iconOnly>x</Button>)).toThrow(/aria-label/);
    err.mockRestore();
  });

  it('forwards ref, className and title', () => {
    const ref = React.createRef();
    render(
      <Button ref={ref} variant="plain" className="px-9 text-white" title="Close menu">
        Menu
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Menu' });
    expect(ref.current).toBe(btn);
    expect(btn.className).toContain('px-9');
    expect(btn.getAttribute('title')).toBe('Close menu');
  });

  it('call-site classes win over variant defaults (tailwind-merge)', () => {
    render(
      <Button variant="primary" size="md" className="px-2 text-label">
        Go
      </Button>,
    );
    const cls = screen.getByRole('button', { name: 'Go' }).className.split(' ');
    expect(cls).toContain('px-2');
    expect(cls).not.toContain('px-[23px]');
    expect(cls).toContain('text-label');
    expect(cls).not.toContain('text-base');
    expect(cls).toContain('text-on-action-primary');
  });

  it('glass variants keep the .btn-glass transition; solid variants animate colour', () => {
    render(
      <>
        <Button variant="glass-orange">Glass</Button>
        <Button variant="primary">Solid</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Glass' }).className).not.toMatch(/transition-colors|duration-200/);
    expect(screen.getByRole('button', { name: 'Solid' }).className).toContain('transition-colors');
  });

  it('a call site can switch the focus ring to gold for dark surfaces', () => {
    render(
      <Button variant="plain" className="text-white data-[focus-visible]:outline-focus-ring-inverse">
        Close
      </Button>,
    );
    const cls = screen.getByRole('button', { name: 'Close' }).className.split(' ');
    expect(cls).toContain('data-[focus-visible]:outline-focus-ring-inverse');
    expect(cls).not.toContain('data-[focus-visible]:outline-focus-ring');
  });

  it('has no axe violations across variants', async () => {
    const { container } = render(
      <div>
        {['primary', 'secondary', 'outline', 'ghost', 'destructive', 'link', 'glass-orange', 'glass-light', 'glass-dark', 'glass-gold', 'plain'].map((v) => (
          <Button key={v} variant={v}>
            {v} action
          </Button>
        ))}
        <Button iconOnly aria-label="Close">
          ×
        </Button>
        <Button href="/x">Go to x</Button>
      </div>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Card', () => {
  it('renders as the given element and merges className over defaults', () => {
    render(
      <Card as="article" className="rounded-2xl p-8" data-testid="card">
        <Card.Body>Body</Card.Body>
      </Card>,
    );
    const card = screen.getByTestId('card');
    expect(card.tagName).toBe('ARTICLE');
    expect(card.className).toContain('rounded-2xl');
    expect(card.className).not.toContain('rounded-card');
    expect(card.className).toContain('shadow-card');
  });
});

describe('fields', () => {
  function Form() {
    const [name, setName] = useState('');
    const [agree, setAgree] = useState(false);
    const [kind, setKind] = useState('');
    return (
      <form>
        <TextInput label="Full name" hint="As on your ID" value={name} onChange={setName} isRequired autoComplete="name" />
        <TextInput label="Email" type="email" error="Enter an email address like name@example.com" />
        <Textarea label="Message" rows={3} />
        <Select label="Enquiry type" options={[{ value: 'a', label: 'Investment' }, { value: 'b', label: 'Media' }]} value={kind} onChange={(v) => setKind(v ?? '')} placeholder="Select enquiry type" />
        <Checkbox isSelected={agree} onChange={setAgree}>
          I agree
        </Checkbox>
        <RadioGroup label="Ticket" defaultValue="1">
          <Radio value="1">Delegate</Radio>
          <Radio value="2">VIP</Radio>
        </RadioGroup>
        <output data-testid="state">{`${name}|${agree}|${kind}`}</output>
      </form>
    );
  }

  it('label is the accessible name; hint and error are described; onChange gets values', () => {
    render(<Form />);
    const name = screen.getByRole('textbox', { name: 'Full name' });
    expect(name.getAttribute('autocomplete')).toBe('name');
    expect(name.hasAttribute('required')).toBe(true);
    expect(document.getElementById(name.getAttribute('aria-describedby')).textContent).toBe('As on your ID');
    fireEvent.change(name, { target: { value: 'Thandi' } });

    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email.getAttribute('aria-invalid')).toBe('true');
    const described = email.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain('Enter an email address like name@example.com');

    fireEvent.click(screen.getByRole('checkbox', { name: 'I agree' }));
    expect(screen.getByTestId('state').textContent).toBe('Thandi|true|');
  });

  it('inputs use the 44px, 16px, border-input look', () => {
    render(<TextInput label="Phone" />);
    const cls = screen.getByRole('textbox', { name: 'Phone' }).className;
    expect(cls).toContain('min-h-control-md');
    expect(cls).toContain('text-body-app');
    expect(cls).toContain('border-border-input');
    expect(cls).toContain('data-[focused]:outline-focus-ring');
  });

  it('has no axe violations', async () => {
    const { container } = render(<Form />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Dialog', () => {
  function Harness({ dismissable = true }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onPress={() => setOpen(true)}>Open booking</Button>
        <Dialog isOpen={open} onOpenChange={setOpen} isDismissable={dismissable} isKeyboardDismissDisabled={!dismissable} aria-labelledby="dlg-title" className="max-w-2xl">
          <h2 id="dlg-title">Book tickets</h2>
          <Button onPress={() => setOpen(false)}>Close</Button>
        </Dialog>
      </>
    );
  }

  it('opens as a named modal dialog, moves focus in, closes on Esc and returns focus', async () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open booking' });
    act(() => trigger.focus());
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Book tickets' });
    expect(dialog.className).toContain('max-w-2xl');
    expect(dialog.className).not.toContain('max-w-lg');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(await axeViolations(dialog)).toEqual([]);

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    fireEvent.keyUp(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('Esc does not close it when keyboard dismiss is disabled (request in flight)', () => {
    render(<Harness dismissable={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open booking' }));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    fireEvent.keyUp(document.activeElement, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('Badge, Alert, Spinner', () => {
  it('Alert danger is role=alert, other tones role=status', () => {
    render(
      <>
        <Alert tone="danger">Couldn't reach PayFast. Your card wasn't charged. Try again.</Alert>
        <Alert tone="success" title="Saved">
          Saved 09:42
        </Alert>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toContain("Couldn't reach PayFast");
    expect(screen.getByRole('status').textContent).toContain('Saved 09:42');
  });

  it('dismissible alert calls onDismiss', () => {
    const onDismiss = vi.fn();
    render(
      <Alert tone="info" onDismiss={onDismiss}>
        You're offline.
      </Alert>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('have no axe violations', async () => {
    const { container } = render(
      <div>
        {['success', 'warning', 'danger', 'info', 'neutral', 'brand'].map((t) => (
          <Badge key={t} tone={t} dot>
            {t}
          </Badge>
        ))}
        {['info', 'success', 'warning', 'danger'].map((t) => (
          <Alert key={t} tone={t} title={t} onDismiss={() => {}}>
            Body
          </Alert>
        ))}
        <Spinner label="Loading tickets" />
      </div>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
