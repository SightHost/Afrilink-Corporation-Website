// Sidebar, PortalShell and Drawer (EXPERIENCE.md "Navigation chrome"; INV-13, INV-14).
import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { Ticket, UserRound } from 'lucide-react';
import { Button, Drawer, PortalShell, Sidebar } from '../index.js';

afterEach(cleanup);
HTMLCanvasElement.prototype.getContext = () => null;

const axeClean = async (node) => {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
};

const groups = [
  { items: [{ href: '/account/', label: 'My tickets', icon: Ticket, active: true }, { href: '/account/profile', label: 'Profile', icon: UserRound }] },
  { label: 'Company', items: [{ href: '/account/company', label: 'Company' }] },
];

describe('Sidebar', () => {
  it('renders a named nav, the logo, groups, and marks the active item (gold bar, bold, aria-current)', async () => {
    const { container } = render(<Sidebar groups={groups} label="Account" logoSrc="/brand/logo-dark-bg.svg" accountMenu={<p>Signed in</p>} footer={<a href="/">Back</a>} />);
    const nav = screen.getByRole('navigation', { name: 'Account' });
    const active = within(nav).getByRole('link', { name: 'My tickets' });
    expect(active.getAttribute('aria-current')).toBe('page');
    expect(active.className).toContain('border-afrilink-gold');
    expect(active.className).toContain('font-bold');
    expect(within(nav).getByRole('link', { name: 'Profile' }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByRole('list', { name: 'Company' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Afrilink' }).getAttribute('src')).toBe('/brand/logo-dark-bg.svg');
    expect(container.firstElementChild.className).toContain('w-admin-sidebar');
    expect(await axeClean(container)).toEqual([]);
  });
});

describe('Drawer', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onPress={() => setOpen(true)}>Open drawer</Button>
        <Drawer isOpen={open} onOpenChange={setOpen} side="left" aria-label="Menu">
          <Button onPress={() => setOpen(false)}>Close</Button>
        </Drawer>
      </>
    );
  }

  it('opens as a labelled dialog with focus inside, and closes on Esc', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open drawer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Menu' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(await axeClean(dialog)).toEqual([]);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('PortalShell', () => {
  it('shows the heading, the sidebar, the Menu button and the children after hydration', async () => {
    const { container } = render(
      <PortalShell title="My tickets" nav={groups} logoSrc="/brand/logo-dark-bg.svg" homeHref="/">
        <p>App content</p>
      </PortalShell>
    );
    expect(screen.getByRole('heading', { name: 'My tickets', level: 1 })).toBeTruthy();
    expect(await screen.findByText('App content')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to afrilinkcorp.co.za' }).getAttribute('href')).toBe('/');
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(menu);
    const drawer = await screen.findByRole('dialog', { name: 'Menu' });
    // Pressing an item closes the drawer
    fireEvent.click(within(drawer).getByRole('link', { name: 'Profile' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await axeClean(container)).toEqual([]);
  });
});
