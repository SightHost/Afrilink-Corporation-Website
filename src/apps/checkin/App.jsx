// @ts-check
// Afrilink check-in (AD-22): check-in staff for an event, event team and
// admin. Not behind Cloudflare Access (AD-7, E01-REQ-14): Supabase sign-in
// and an event-scoped role only. Scanning arrives with E05.
import React from 'react';
import PortalShell from '../PortalShell.jsx';
import RoleGate from '../RoleGate.jsx';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import { Button } from '../../ui/index.js';
import { withBase } from '../../lib/paths';

/**
 * @param {{ authClient?: any, navigate?: (url: string) => void }} [props] for tests
 */
export default function App({ authClient, navigate } = {}) {
  return (
    <AuthProvider client={authClient}>
      <PortalShell title="Afrilink check-in">
        <RoleGate need="checkin" redirect={navigate}>
          <p className="text-body-app text-text-secondary">Ticket scanning for your events opens here before the event day.</p>
          <Button variant="outline" href={withBase('/account/')} className="mt-6">
            My tickets
          </Button>
        </RoleGate>
      </PortalShell>
    </AuthProvider>
  );
}
