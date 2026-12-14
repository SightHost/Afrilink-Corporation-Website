// @ts-check
// Afrilink account (AD-22, E01): wouter routes under /account.
//   /account/sign-in          email code sign-in (anyone; the centred shell)
//   /account/                 My Tickets
//   /account/tickets/:id      one ticket, printable
//   /account/profile          own details
//   /account/orders           placeholder until E02/E04
//   /account/company[/bookings] placeholder for company bookers until E03
// Signed-in routes use the sidebar shell (AccountShell → src/ui PortalShell).
// Anything else under /account goes to My Tickets. Every src/ui Button/Link
// href inside /account navigates client-side through wouter (so a saved
// ticket opens offline); other hrefs load the page.
import React, { useCallback, useEffect } from 'react';
import { Redirect, Route, Router, Switch, useLocation } from 'wouter';
import { Building2, Receipt } from 'lucide-react';
import { EmptyState, RouterProvider } from '../../ui/index.js';
import PortalShell from '../PortalShell.jsx';
import RoleGate from '../RoleGate.jsx';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import SignIn from './SignIn.jsx';
import AccountHome from './AccountHome.jsx';
import AccountShell from './AccountShell.jsx';
import TicketDetail from './TicketDetail.jsx';
import Profile from './Profile.jsx';
import { withBase } from '../../lib/paths';
import { useAuth } from '../../lib/auth/useAuth.js';
import { clearTicketCache } from './ticketCache.js';

/**
 * Whenever the session ends (sign-out here or in another tab, a revoked or
 * expired session, a 401 from /api/me), remove the offline ticket copy: it
 * holds holder names and ticket ids.
 */
function ClearCacheWhenSignedOut() {
  const { status } = useAuth();
  useEffect(() => {
    if (status === 'signed-out') clearTicketCache();
  }, [status]);
  return null;
}

/** Client-side navigation for hrefs under /account; full loads elsewhere. */
function LinkRouter({ children }) {
  const [, setLocation] = useLocation();
  const navigate = useCallback(
    (/** @type {string} */ href) => {
      const base = withBase('/account');
      if (href === base || href.startsWith(`${base}/`)) setLocation(`~${href}`);
      else window.location.assign(href);
    },
    [setLocation]
  );
  return <RouterProvider navigate={navigate}>{children}</RouterProvider>;
}

/**
 * @param {{ title: string, navigate?: (url: string) => void, children?: React.ReactNode }} props
 */
function SignedIn({ title, navigate, children }) {
  return (
    <AccountShell title={title} navigate={navigate}>
      <RoleGate need="signed-in" redirect={navigate}>
        {children}
      </RoleGate>
    </AccountShell>
  );
}

/**
 * @param {{ authClient?: any, getCaptchaToken?: () => Promise<string>, navigate?: (url: string) => void }} [props]
 *   all optional and for tests; the page renders <App /> with none
 */
export default function App({ authClient, getCaptchaToken, navigate } = {}) {
  return (
    <AuthProvider client={authClient}>
      <ClearCacheWhenSignedOut />
      {/* ssrPath: the page is prerendered once at /account/; hydration starts
          from that path, then wouter switches to the real one (deep links). */}
      <Router base={withBase('/account')} ssrPath={withBase('/account/')}>
        <LinkRouter>
          <Switch>
            <Route path="/sign-in">
              <PortalShell title="Sign in to Afrilink">
                <SignIn getCaptchaToken={getCaptchaToken} navigate={navigate} />
              </PortalShell>
            </Route>
            <Route path="/">
              <SignedIn title="My tickets" navigate={navigate}>
                <AccountHome />
              </SignedIn>
            </Route>
            <Route path="/tickets/:id">
              {(params) => (
                <SignedIn title="Your ticket" navigate={navigate}>
                  <TicketDetail id={params.id} />
                </SignedIn>
              )}
            </Route>
            <Route path="/profile">
              <SignedIn title="Profile" navigate={navigate}>
                <Profile />
              </SignedIn>
            </Route>
            <Route path="/orders">
              <SignedIn title="Orders" navigate={navigate}>
                <EmptyState icon={Receipt} title="Your orders appear here." className="rounded-card border border-border-subtle bg-surface" />
              </SignedIn>
            </Route>
            <Route path="/company">
              <SignedIn title="Company" navigate={navigate}>
                <EmptyState icon={Building2} title="Company bookings appear here." className="rounded-card border border-border-subtle bg-surface" />
              </SignedIn>
            </Route>
            <Route path="/company/bookings">
              <SignedIn title="Company bookings" navigate={navigate}>
                <EmptyState icon={Building2} title="Company bookings appear here." className="rounded-card border border-border-subtle bg-surface" />
              </SignedIn>
            </Route>
            <Route>
              <Redirect to="/" replace />
            </Route>
          </Switch>
        </LinkRouter>
      </Router>
    </AuthProvider>
  );
}
