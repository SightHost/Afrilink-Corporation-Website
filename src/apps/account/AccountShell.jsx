// @ts-check
// The signed-in /account shell (EXPERIENCE.md "Navigation chrome"): src/ui
// PortalShell with the navy Sidebar. Items My tickets, Orders, Profile; a
// "Company" group only for company bookers; the account menu (email, staff
// links when `access` allows, Sign out) at the bottom. The active item
// follows the wouter location. Sign out also removes the offline ticket copy.
import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { Building2, ClipboardList, LayoutDashboard, LogOut, Receipt, ScanLine, Ticket, UserRound } from 'lucide-react';
import { Button, focusRingInverse, PortalShell } from '../../ui/index.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { withBase } from '../../lib/paths';
import { clearTicketCache } from './ticketCache.js';

const at = (/** @type {string} */ p) => withBase(`/account${p}`);

/**
 * Sidebar groups for a location inside /account (wouter-relative, e.g. "/tickets/x").
 * @param {string} location
 * @param {boolean} isBooker
 * @returns {import('../../ui/shells/Sidebar.jsx').SidebarGroup[]}
 */
export function accountNav(location, isBooker) {
  const groups = [
    {
      items: [
        { href: at('/'), label: 'My tickets', icon: Ticket, active: location === '/' || location.startsWith('/tickets') },
        { href: at('/orders'), label: 'Orders', icon: Receipt, active: location.startsWith('/orders') },
        { href: at('/profile'), label: 'Profile', icon: UserRound, active: location.startsWith('/profile') },
      ],
    },
  ];
  if (isBooker) {
    groups.push({
      label: 'Company',
      items: [
        { href: at('/company'), label: 'Company', icon: Building2, active: location === '/company' },
        { href: at('/company/bookings'), label: 'Bookings', icon: ClipboardList, active: location.startsWith('/company/bookings') },
      ],
    });
  }
  return groups;
}

const menuLink = `flex min-h-control-md w-full items-center justify-start gap-3 rounded-full px-3 text-body-sm font-medium text-text-on-inverse data-[hovered]:bg-text-on-inverse/5 ${focusRingInverse}`;

/** @param {{ navigate?: (url: string) => void }} props */
function AccountMenu({ navigate }) {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const me = auth.me;
  if (!me) return null;
  const go = navigate ?? ((/** @type {string} */ url) => window.location.assign(url));

  const onSignOut = async () => {
    setSigningOut(true);
    clearTicketCache();
    try {
      await auth.signOut();
    } finally {
      go(withBase('/account/sign-in'));
    }
  };

  return (
    <div className="space-y-1">
      <p className="px-3 pb-2 text-caption text-text-on-inverse/80">
        Signed in as <span className="block break-all text-body-sm font-semibold text-text-on-inverse">{me.user.email ?? 'your account'}</span>
      </p>
      {me.access?.console && (
        <Button variant="plain" href={withBase('/admin/')} className={menuLink}>
          <LayoutDashboard aria-hidden="true" className="h-5 w-5" />
          Organiser console
        </Button>
      )}
      {me.access?.checkin && (
        <Button variant="plain" href={withBase('/checkin/')} className={menuLink}>
          <ScanLine aria-hidden="true" className="h-5 w-5" />
          Check-in
        </Button>
      )}
      <Button variant="plain" onPress={onSignOut} isDisabled={signingOut} className={menuLink}>
        <LogOut aria-hidden="true" className="h-5 w-5" />
        Sign out
      </Button>
    </div>
  );
}

/**
 * @param {{ title: string, navigate?: (url: string) => void, children?: React.ReactNode }} props
 */
export default function AccountShell({ title, navigate, children }) {
  const auth = useAuth();
  const [location] = useLocation();
  const isBooker = Boolean(auth.me?.roles?.some((r) => r.role === 'company_booker'));
  return (
    <PortalShell
      title={title}
      nav={accountNav(location, isBooker)}
      account={<AccountMenu navigate={navigate} />}
      logoSrc={withBase('/brand/logo-dark-bg.svg')}
      homeHref={withBase('/')}
    >
      {children}
    </PortalShell>
  );
}
