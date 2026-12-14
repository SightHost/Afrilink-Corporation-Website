// @ts-check
// Afrilink event console (AD-22): prerendered shell; screens and routes come with their epics.
import React from 'react';
import PortalShell from '../PortalShell.jsx';
import OpsStatus from './OpsStatus.jsx';

export default function App() {
  return (
    <PortalShell title="Afrilink event console" body="Event setup, orders, payments and delegates for the Afrilink event team. This console is coming soon.">
      <OpsStatus />
    </PortalShell>
  );
}
