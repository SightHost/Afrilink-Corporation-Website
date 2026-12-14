// Spike S3: render the sample invoice with pdf-lib in Node (same V8 engine as
// workerd) and measure true CPU time with process.cpuUsage(). Writes the
// sample PDFs next to this file.
//   node spikes/pdf/bench-node.mjs [n]

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderTaxDocument } from '../../worker/pdf/tax-invoice.js';
import { sampleInvoice } from './sample-invoice.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const font = (n) => readFileSync(here(`../../worker/pdf/fonts/PlusJakartaSans-${n}.ttf`));
const jakarta = { regular: font('Regular'), bold: font('Bold') };
const n = Number(process.argv[2] ?? 50);

const variants = [
  ['standard', {}],
  ['jakarta-subset', { fonts: jakarta, subset: true }],
  ['jakarta-full', { fonts: jakarta, subset: false }],
];

for (const [name, opts] of variants) {
  // Cold: the first render in this process (module, font parse and JIT warm-up).
  const w0 = process.cpuUsage();
  let bytes = await renderTaxDocument(sampleInvoice, opts);
  const w = process.cpuUsage(w0);
  // Warm: average over n renders. Windows ticks CPU time in ~15.6 ms steps, so
  // a single warm render cannot be timed on its own.
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) bytes = await renderTaxDocument(sampleInvoice, opts);
  const c = process.cpuUsage(c0);
  const wall = performance.now() - t0;
  console.log(
    `${name.padEnd(15)} bytes=${String(bytes.length).padStart(6)}  first=${((w.user + w.system) / 1000).toFixed(0)}ms cpu  ` +
      `warm avg=${((c.user + c.system) / 1000 / n).toFixed(2)}ms cpu, ${(wall / n).toFixed(2)}ms wall (n=${n})`
  );
  if (name !== 'jakarta-full') writeFileSync(here(`sample-pdflib-${name.replace('-subset', '')}.pdf`), bytes);
}
