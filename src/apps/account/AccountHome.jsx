// @ts-check
// /account/ home for a signed-in person (E01). My Tickets arrives with story 2;
// until then the empty state says where tickets will appear. Staff see a link
// to the organiser console (EXPERIENCE.md "Navigation chrome").
import React, { useState } from 'react';
import { Ticket } from 'lucide-react';
import { Button, EmptyState } from '../../ui/index.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { withBase } from '../../lib/paths';

/**
 * @param {{ navigate?: (url: string) => void }} props injectable for tests
 */
export default function AccountHome({ navigate }) {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const go = navigate ?? ((/** @type {string} */ url) => window.location.assign(url));
  const me = auth.me;

  const onSignOut = async () => {
    setSigningOut(true);
    try {
      await auth.signOut();
    } finally {
      go(withBase('/account/sign-in'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-app text-text-secondary">
          Signed in as <strong className="font-semibold text-text">{me?.user.email ?? 'your account'}</strong>
        </p>
        <div className="flex flex-wrap gap-3">
          {me?.access.console && (
            <Button variant="secondary" href={withBase('/admin/')}>
              Organiser console
            </Button>
          )}
          {me?.access.checkin && (
            <Button variant="outline" href={withBase('/checkin/')}>
              Check-in
            </Button>
          )}
          <Button variant="outline" onPress={onSignOut} loading={signingOut}>
            Sign out
          </Button>
        </div>
      </div>
      <EmptyState
        icon={Ticket}
        title="Your tickets appear here."
        body="Tickets you buy, or that a company books for you, will show here."
        className="rounded-card border border-border-subtle"
      />
    </div>
  );
}
