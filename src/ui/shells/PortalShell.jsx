// @ts-check
// PortalShell for the signed-in account app (EXPERIENCE.md "Navigation
// chrome"; AD-22). At lg and up: a fixed navy Sidebar beside the content,
// which sits on the website's light page background under a corporate
// section heading. Below lg: a slim navy top bar with the logo and a "Menu"
// button that opens the same Sidebar in a left Drawer (focus trapped, Esc
// closes). The app inside renders only after hydration (it depends on the
// session and URL); on the static GitHub Pages preview there is no Worker,
// so the shell says the portal is not available there instead.
import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Button, focusRingInverse } from '../primitives/Button.jsx';
import { Drawer } from '../primitives/Drawer.jsx';
import { Spinner } from '../primitives/Spinner.jsx';
import { Sidebar } from './Sidebar.jsx';

const isPreviewHost = () => typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

/**
 * @param {{
 *   title: string,
 *   eyebrow?: string,
 *   nav: import('./Sidebar.jsx').SidebarGroup[],
 *   account?: React.ReactNode,
 *   logoSrc: string,
 *   homeHref: string,
 *   homeLabel?: string,
 *   navLabel?: string,
 *   children?: React.ReactNode,
 * }} props
 */
export function PortalShell({
  title,
  eyebrow = 'Afrilink account',
  nav,
  account,
  logoSrc,
  homeHref,
  homeLabel = 'Back to afrilinkcorp.co.za',
  navLabel = 'Account',
  children,
}) {
  const [host, setHost] = useState(/** @type {'pending' | 'preview' | 'live'} */ ('pending'));
  useEffect(() => setHost(isPreviewHost() ? 'preview' : 'live'), []);
  const [menuOpen, setMenuOpen] = useState(false);

  const footer = (
    <Button variant="plain" href={homeHref} className={`text-body-sm font-medium text-text-on-inverse underline-offset-2 data-[hovered]:underline ${focusRingInverse} rounded-sm`}>
      {homeLabel}
    </Button>
  );
  const sidebar = (/** @type {(() => void) | undefined} */ onNavigate) => (
    <Sidebar groups={nav} label={navLabel} logoSrc={logoSrc} accountMenu={account} footer={footer} onNavigate={onNavigate} />
  );

  return (
    <div className="min-h-screen bg-surface-muted">
      <aside className="hidden print:!hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex">{sidebar(undefined)}</aside>

      <div className="sticky top-0 z-20 flex h-14 items-center justify-between bg-surface-inverse px-4 print:!hidden lg:hidden">
        <img src={logoSrc} alt="Afrilink" className="h-7 w-auto" />
        <Button
          variant="plain"
          onPress={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          className={`inline-flex min-h-control-md items-center gap-2 rounded-full px-4 text-body-sm font-semibold text-text-on-inverse ${focusRingInverse}`}
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
          Menu
        </Button>
      </div>
      <Drawer isOpen={menuOpen} onOpenChange={setMenuOpen} side="left" aria-label="Menu" className="bg-surface-inverse">
        <div className="flex justify-end px-3 pt-3">
          <Button
            variant="plain"
            iconOnly
            aria-label="Close menu"
            onPress={() => setMenuOpen(false)}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-text-on-inverse ${focusRingInverse}`}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </Button>
        </div>
        {sidebar(() => setMenuOpen(false))}
      </Drawer>

      <main className="lg:pl-admin-sidebar print:!pl-0">
        <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-14">
          <p className="eyebrow mb-2">{eyebrow}</p>
          <h1 className="text-title-lg text-text">{title}</h1>
          <div className="mt-8">
            {host === 'pending' && <Spinner label="Loading" />}
            {host === 'preview' && <p className="text-body-app text-text-secondary">The portal is not available on this preview site.</p>}
            {host === 'live' && children}
          </div>
        </div>
      </main>
    </div>
  );
}
