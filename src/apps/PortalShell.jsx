// @ts-check
// Placeholder shell shared by the three portal apps (AD-22). Each app
// prerenders this at /account/, /admin/ and /checkin/; the Worker serves the
// same HTML for deep links under those paths. Real screens and wouter routes
// arrive with E01, E05 and E06. Built only from src/ui (INV-13).
// `children` (optional) render under the body text, except on the static
// preview host, where there is no Worker to answer them.
import React, { useEffect, useState } from 'react';
import { Badge, Button, Card } from '../ui/index.js';
import { withBase } from '../lib/paths';

/** The GitHub Pages copy is static only: no Worker, so no portal (AD-22). */
const isPreviewHost = () => typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

/**
 * @param {{ title: string, body: string, children?: React.ReactNode }} props
 */
export default function PortalShell({ title, body, children }) {
  // Decided after hydration so the prerendered HTML is the same everywhere.
  const [preview, setPreview] = useState(false);
  useEffect(() => setPreview(isPreviewHost()), []);

  return (
    <main className="min-h-screen bg-surface-muted px-4 py-16 sm:px-6">
      <Card as="section" padding="lg" className="mx-auto max-w-xl" aria-labelledby="portal-shell-title">
        <img src={withBase('/brand/logo-light-bg.svg')} alt="Afrilink" className="mb-8 h-10 w-auto" />
        <h1 id="portal-shell-title" className="text-title-lg text-text">
          {title}
        </h1>
        {preview ? (
          <p className="mt-4 text-body-app text-text-secondary">The portal is not available on this preview site.</p>
        ) : (
          <>
            <Badge tone="info" dot className="mt-4">
              Coming soon
            </Badge>
            <p className="mt-4 text-body-app text-text-secondary">{body}</p>
            {children}
          </>
        )}
        <Button variant="outline" href={withBase('/')} className="mt-8">
          Back to the Afrilink website
        </Button>
      </Card>
    </main>
  );
}
