// @ts-check
// Session and role gate for the portal apps (E01-REQ-13, EXPERIENCE.md
// "Permission denied" and "Signed out"). Shows children only when the
// signed-in caller may use this app:
//   need 'signed-in' → any session; 'console' → event_team, finance or admin;
//   'checkin' → checkin_staff (any event), event_team or admin.
// Signed out → sign-in, returning here afterwards. Lacking the role → a plain
// message and a link to the person's account; no data from the app loads.
// Offline (AuthProvider could not reach /api/me) counts as the error state
// for 'console' and 'checkin', whose roles cannot be read; 'signed-in' apps
// carry on (My Tickets shows its saved copy).
// This chooses screens only: the Worker and the database enforce access.
import React, { useEffect } from 'react';
import { Alert, Button, Spinner } from '../ui/index.js';
import { useAuth } from '../lib/auth/useAuth.js';
import { BASE_PATH, withBase } from '../lib/paths';
import { currentNext, signInPath } from '../lib/auth/safeNext.js';

const FORBIDDEN_COPY = {
  console: 'This page is for the Afrilink event team.',
  checkin: 'This page is for Afrilink check-in staff.',
};

/**
 * @param {{
 *   need: 'signed-in' | 'console' | 'checkin',
 *   children?: React.ReactNode,
 *   redirect?: (url: string) => void,
 * }} props `redirect` is injectable for tests (default location.assign)
 */
export default function RoleGate({ need, children, redirect }) {
  const auth = useAuth();
  const signedOut = auth.status === 'signed-out';

  useEffect(() => {
    if (!signedOut) return;
    const url = withBase(signInPath(currentNext(BASE_PATH)));
    (redirect ?? ((u) => window.location.assign(u)))(url);
  }, [signedOut, redirect]);

  if (auth.status === 'loading') return <Spinner label="Checking your sign-in" />;
  if (signedOut) return <Spinner label="Taking you to sign in" />;
  if (auth.status === 'error' || !auth.me || (auth.offline && need !== 'signed-in')) {
    return (
      <Alert tone="danger" title="We couldn't check your sign-in." action={<Button variant="outline" size="sm" onPress={auth.retry}>Try again</Button>}>
        Check your connection, then try again.
      </Alert>
    );
  }

  const allowed = need === 'signed-in' || Boolean(auth.me.access?.[need]);
  if (!allowed) {
    return (
      <div className="space-y-4">
        <p className="text-body-app text-text">{FORBIDDEN_COPY[/** @type {'console' | 'checkin'} */ (need)]}</p>
        <Button variant="secondary" href={withBase('/account/')}>
          Go to your account
        </Button>
      </div>
    );
  }
  return <>{children}</>;
}
