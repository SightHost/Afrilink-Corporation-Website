// @ts-check
// Afrilink event console (AD-22, E01-REQ-13): event team, finance and admin.
// Signed out → sign-in; any other signed-in person sees "This page is for
// the Afrilink event team." Cloudflare Access sits in front of /admin/* and
// /api/admin/* as well (AD-7). Screens arrive with E06; today: job status.
import React from 'react';
import PortalShell from '../PortalShell.jsx';
import RoleGate from '../RoleGate.jsx';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import { Button } from '../../ui/index.js';
import { withBase } from '../../lib/paths';
import OpsStatus from './OpsStatus.jsx';
import DemoReset from './DemoReset.jsx';

/**
 * @param {{ authClient?: any, navigate?: (url: string) => void }} [props] for tests
 */
export default function App({ authClient, navigate } = {}) {
  return (
    <AuthProvider client={authClient}>
      <PortalShell
        title="Afrilink event console"
        body="Event setup, orders, payments and delegates for the Afrilink event team arrive here in coming releases."
        wide
      >
        <RoleGate need="console" redirect={navigate}>
          <Button variant="outline" href={withBase('/account/')}>
            My tickets
          </Button>
          <OpsStatus />
          <DemoReset />
        </RoleGate>
      </PortalShell>
    </AuthProvider>
  );
}
