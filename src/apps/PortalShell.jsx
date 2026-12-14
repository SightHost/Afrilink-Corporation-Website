// @ts-check
// Shell shared by the three portal apps (AD-22): logo, one card, and a link
// back to the website. Each app prerenders it at /account/, /admin/ and
// /checkin/; the Worker serves the same HTML for deep links under those paths.
// Built only from src/ui (INV-13).
//
// The app inside (`children`) renders only after hydration: it depends on the
// browser's session and URL, which a prerendered page cannot know. On the
// static GitHub Pages preview there is no Worker, so the shell says the
// portal is not available there instead.
import React, { useEffect, useState } from 'react';
import { Button, Card, Spinner } from '../ui/index.js';
import { withBase } from '../lib/paths';

/** The GitHub Pages copy is static only: no Worker, so no portal (AD-22). */
const isPreviewHost = () => typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

/**
 * @param {{ title: string, body?: React.ReactNode, children?: React.ReactNode, wide?: boolean }} props
 */
export default function PortalShell({ title, body, children, wide = false }) {
  // Decided after hydration so the prerendered HTML is the same everywhere.
  const [host, setHost] = useState(/** @type {'pending' | 'preview' | 'live'} */ ('pending'));
  useEffect(() => setHost(isPreviewHost() ? 'preview' : 'live'), []);

  return (
    <main className="min-h-screen bg-surface-muted px-4 py-16 sm:px-6">
      <Card as="section" padding="lg" className={wide ? 'mx-auto max-w-3xl' : 'mx-auto max-w-xl'} aria-labelledby="portal-shell-title">
        <img src={withBase('/brand/logo-light-bg.svg')} alt="Afrilink" className="mb-8 h-10 w-auto" />
        <h1 id="portal-shell-title" className="text-title-lg text-text">
          {title}
        </h1>
        {body && <p className="mt-4 text-body-app text-text-secondary">{body}</p>}
        {host === 'pending' && (
          <div className="mt-6">
            <Spinner label="Loading" />
          </div>
        )}
        {host === 'preview' && <p className="mt-4 text-body-app text-text-secondary">The portal is not available on this preview site.</p>}
        {host === 'live' && <div className="mt-6">{children}</div>}
        <Button variant="outline" href={withBase('/')} className="mt-8">
          Back to the Afrilink website
        </Button>
      </Card>
    </main>
  );
}
