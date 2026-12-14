// @ts-check
// "Reset demo data" for an admin in the client demo (docs/DEMO.md). Shown
// only when the auth client is the demo stand-in (`client.demo`) and the
// signed-in person is an admin; calls POST /api/admin/demo/reset, which puts
// the Worker's sample data back to its starting state (orders, tickets and
// profile edits made during the demo are dropped). Never shown on a live site.
import React, { useEffect, useState } from 'react';
import { Alert, Button, Card } from '../../ui/index.js';
import { apiFetch } from '../../lib/api/client.js';
import { useAuth } from '../../lib/auth/useAuth.js';

export default function DemoReset() {
  const auth = useAuth();
  const [isDemo, setIsDemo] = useState(false);
  const [state, setState] = useState(/** @type {'idle' | 'busy' | 'done' | 'error'} */ ('idle'));

  useEffect(() => {
    let live = true;
    auth
      .getClient()
      .then((c) => {
        if (live) setIsDemo(Boolean(c?.demo));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [auth]);

  if (!isDemo || !auth.me?.access?.admin) return null;

  const reset = async () => {
    setState('busy');
    try {
      await apiFetch('/api/admin/demo/reset', { method: 'POST' }, { getAccessToken: auth.getAccessToken });
      setState('done');
    } catch {
      setState('error');
    }
  };

  return (
    <Card as="section" padding="md" className="mt-8 border border-border-subtle bg-surface-muted" aria-labelledby="demo-reset-heading">
      <h2 id="demo-reset-heading" className="text-title-sm text-text">
        Demo data
      </h2>
      <p className="mt-2 text-body-sm text-text-secondary">
        Put the sample orders, tickets and details back to how the demo started. Anything bought or changed during the demo is removed.
      </p>
      {state === 'done' && (
        <Alert tone="success" className="mt-4">
          The demo data is back to its starting state.
        </Alert>
      )}
      {state === 'error' && (
        <Alert tone="danger" className="mt-4">
          We couldn't reset the demo data. Try again.
        </Alert>
      )}
      <Button variant="outline" onPress={reset} loading={state === 'busy'} isDisabled={state === 'busy'} className="mt-4">
        Reset demo data
      </Button>
    </Card>
  );
}
