// Spike S3, path B: try @react-pdf/renderer v4 inside workerd.
//   npx wrangler dev -c spikes/pdf/wrangler.reactpdf.jsonc
//   GET /render            -> PDF, or the error text if rendering fails
//   GET /bench?n=20        -> per-render timings

import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { InvoiceDocument } from './invoice-reactpdf.js';
import { sampleInvoice } from './sample-invoice.js';

async function renderBytes() {
  const instance = pdf(React.createElement(InvoiceDocument, { doc: sampleInvoice }));
  const blob = await instance.toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/render') {
        return new Response(await renderBytes(), { headers: { 'content-type': 'application/pdf' } });
      }
      if (url.pathname === '/bench') {
        const n = Math.min(Number(url.searchParams.get('n') ?? 20), 100);
        const ms = [];
        let bytes = 0;
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          bytes = (await renderBytes()).length;
          ms.push(performance.now() - t0);
        }
        const sorted = [...ms].sort((a, b) => a - b);
        return Response.json({ n, bytes, first_ms: ms[0], median_ms: sorted[Math.floor(n / 2)], max_ms: sorted[n - 1] });
      }
    } catch (err) {
      return new Response(`react-pdf failed in workerd:\n${err?.stack ?? err}`, { status: 500 });
    }
    return new Response('not found', { status: 404 });
  },
};
