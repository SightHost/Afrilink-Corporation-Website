// Spike S3, path B: render the sample invoice with @react-pdf/renderer in Node
// (stands in for the browser render, which uses the same engine) and time it.
//   node spikes/pdf/render-reactpdf-node.mjs [n]

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import { InvoiceDocument, registerJakarta } from './invoice-reactpdf.js';
import { sampleInvoice } from './sample-invoice.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const n = Number(process.argv[2] ?? 20);
registerJakarta(
  here('../../worker/pdf/fonts/PlusJakartaSans-Regular.ttf'),
  here('../../worker/pdf/fonts/PlusJakartaSans-Bold.ttf')
);

for (const family of ['Helvetica', 'Plus Jakarta Sans']) {
  const el = React.createElement(InvoiceDocument, { doc: sampleInvoice, family });
  const w0 = process.cpuUsage();
  let buf = await renderToBuffer(el);
  const w = process.cpuUsage(w0);
  const c0 = process.cpuUsage();
  for (let i = 0; i < n; i++) buf = await renderToBuffer(el);
  const c = process.cpuUsage(c0);
  console.log(
    `${family.padEnd(18)} bytes=${String(buf.length).padStart(6)}  first=${((w.user + w.system) / 1000).toFixed(0)}ms cpu  ` +
      `warm avg=${((c.user + c.system) / 1000 / n).toFixed(1)}ms cpu (n=${n})`
  );
  if (family !== 'Helvetica') writeFileSync(here('sample-reactpdf-jakarta.pdf'), buf);
}
