// Spike S3, path A: pdf-lib inside a Worker. Run with
//   npx wrangler dev -c spikes/pdf/wrangler.pdflib.jsonc
// Routes:
//   GET /render?font=standard|jakarta[&subset=0]   -> the PDF
//   GET /bench?font=standard|jakarta&n=20           -> per-render timings (JSON)
//   GET /link?id=<doc>&ttl=<seconds>                -> a signed link
//   GET /api/links/documents/:id?exp=&sig=          -> verify, then serve the PDF
//
// In production the PDF is rendered once by a cron job, stored in the private
// `documents` bucket and the link route streams the stored object. Here the
// link route renders on demand, because the spike has no bucket.

import { renderTaxDocument } from '../../worker/pdf/tax-invoice.js';
import { signLink, verifyLink } from '../../worker/pdf/signed-link.js';
import { sampleInvoice } from './sample-invoice.js';
import jakartaRegular from '../../worker/pdf/fonts/PlusJakartaSans-Regular.ttf';
import jakartaBold from '../../worker/pdf/fonts/PlusJakartaSans-Bold.ttf';

const fontsFor = (name) => (name === 'jakarta' ? { regular: jakartaRegular, bold: jakartaBold } : undefined);

const pdfResponse = (bytes, name) =>
  new Response(bytes, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${name}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const q = url.searchParams;

    if (url.pathname === '/render') {
      const bytes = await renderTaxDocument(sampleInvoice, {
        fonts: fontsFor(q.get('font')),
        subset: q.get('subset') !== '0',
      });
      return pdfResponse(bytes, sampleInvoice.number);
    }

    if (url.pathname === '/bench') {
      const n = Math.min(Number(q.get('n') ?? 20), 200);
      const opts = { fonts: fontsFor(q.get('font')), subset: q.get('subset') !== '0' };
      const ms = [];
      let size = 0;
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        const bytes = await renderTaxDocument(sampleInvoice, opts);
        ms.push(performance.now() - t0);
        size = bytes.length;
      }
      const sorted = [...ms].sort((a, b) => a - b);
      return Response.json({
        font: q.get('font') ?? 'standard',
        subset: opts.subset,
        n,
        bytes: size,
        first_ms: ms[0],
        median_ms: sorted[Math.floor(n / 2)],
        p95_ms: sorted[Math.floor(n * 0.95)],
        max_ms: sorted[n - 1],
        total_ms: ms.reduce((a, b) => a + b, 0),
      });
    }

    if (url.pathname === '/link') {
      const path = await signLink(env.LINK_SIGNING_SECRET, {
        id: q.get('id') ?? sampleInvoice.number,
        ttlSeconds: Number(q.get('ttl') ?? 90 * 86400),
      });
      return Response.json({ url: new URL(path, url.origin).toString() });
    }

    const m = url.pathname.match(/^\/api\/links\/documents\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const check = await verifyLink(env.LINK_SIGNING_SECRET, { id, exp: q.get('exp'), sig: q.get('sig') });
      if (!check.ok) return new Response(check.reason, { status: check.status });
      // Production: look up documents.storage_path for id and stream it from the bucket.
      return pdfResponse(await renderTaxDocument(sampleInvoice), id);
    }

    return new Response('not found', { status: 404 });
  },
};
