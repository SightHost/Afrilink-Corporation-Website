// @ts-check
// Afrilink account (AD-22, E01): wouter routes under /account.
//   /account/sign-in  email code sign-in (anyone)
//   /account/         the signed-in home (My Tickets arrives with story 2)
// Anything else under /account goes to the home.
import React from 'react';
import { Redirect, Route, Router, Switch } from 'wouter';
import PortalShell from '../PortalShell.jsx';
import RoleGate from '../RoleGate.jsx';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import SignIn from './SignIn.jsx';
import AccountHome from './AccountHome.jsx';
import { withBase } from '../../lib/paths';

/**
 * @param {{ authClient?: any, getCaptchaToken?: () => Promise<string>, navigate?: (url: string) => void }} [props]
 *   all optional and for tests; the page renders <App /> with none
 */
export default function App({ authClient, getCaptchaToken, navigate } = {}) {
  return (
    <AuthProvider client={authClient}>
      {/* ssrPath: the page is prerendered once at /account/; hydration starts
          from that path, then wouter switches to the real one (deep links). */}
      <Router base={withBase('/account')} ssrPath={withBase('/account/')}>
        <Switch>
          <Route path="/sign-in">
            <PortalShell title="Sign in to Afrilink">
              <SignIn getCaptchaToken={getCaptchaToken} navigate={navigate} />
            </PortalShell>
          </Route>
          <Route path="/">
            <PortalShell title="Your Afrilink account" wide>
              <RoleGate need="signed-in" redirect={navigate}>
                <AccountHome navigate={navigate} />
              </RoleGate>
            </PortalShell>
          </Route>
          <Route>
            <Redirect to="/" replace />
          </Route>
        </Switch>
      </Router>
    </AuthProvider>
  );
}
