---
id: 3
type: spike
title: "Can a Worker render a one-page tax invoice PDF within CPU limits?"
parent: epic-foundation
covers: []
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: []
refined: true
hitl: false
risk: medium
---

# Can a Worker render a one-page tax invoice PDF within CPU limits?

## Description

E02 issues a tax invoice inside the payment flow (AD-12), rendered once with pdf-lib in the Worker. If pdf-lib exceeds the CPU limit, Browser Rendering is the fallback and AD-12 is amended. Waiting: E02.

## Approach

1. Render a one-page tax invoice with all SARS fields using pdf-lib and standard fonts.
2. Repeat with embedded Plus Jakarta Sans.
3. Measure CPU time per render under `wrangler dev` and on the staging Worker.
4. Store the PDF in a private Supabase Storage bucket and serve it by an HMAC-signed link with expiry.
5. Time box: 2 days.

## Acceptance Criteria

1. **Render fits:** Both font variants render within the Workers Paid CPU limit.
   Verify: Spike Notes, CPU ms per render.
2. **SARS fields:** The sample shows every field the spine's compliance list names.
   Verify: Spike Notes, sample PDF path.
3. **Signed link:** A valid signed link downloads the PDF; an expired one is refused.
   Verify: Spike Notes, check 3.
4. **Decision:** pdf-lib kept, or Browser Rendering adopted.
   Verify: Spike Notes, `Decision:` line.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-11, AD-12)

## Notes

- Assumption: The staging project from spike 1 supplies the private bucket; without it, steps 1–3 still run locally.
- Result (2026-12-14, local only): pdf-lib 1.17.1 renders the one-page tax invoice in workerd (`wrangler dev`) with a median of 3 ms (p95 5 ms, 76 ms for the first render in a fresh isolate) using standard fonts. With embedded Plus Jakarta Sans it takes a median of 69 ms (p95 103 ms, max 139 ms). Node CPU agrees: 4.5–4.9 ms and 75–86 ms. Both are far below the 30 s Paid limit (AC 1). Comparison and method: `spikes/pdf/README.md`.
- Result: the sample shows every SARS field: the words "Tax Invoice", supplier name, address and VAT number, serial number, issue date, buyer name, address and VAT number (over R5,000), description, quantity, value, VAT and total incl. VAT. See `spikes/pdf/sample-pdflib-standard.pdf` and `spikes/pdf/sample-pdflib-jakarta.pdf` (AC 2). `assertTaxFields` in `worker/pdf/tax-invoice.js` refuses a snapshot that lacks any of them. The supplier street address and VAT number in the sample are placeholders.
- Result: check 3. `worker/pdf/signed-link.js` (HMAC-SHA256, Web Crypto, `documents:<id>:<exp>`): a valid link gives 200 with the PDF; an expired one gives 410; a changed sig, an extended exp or another id gives 403 (AC 3).
- Result: SightHost's `@react-pdf/renderer` 4.9.2 does not run in workerd. pdfkit needs `import.meta.url` to find its ICC profile, and yoga-layout compiles Wasm at runtime, which Workers forbid ("Wasm code generation disallowed by embedder"). Rendering it in the browser works (24–37 ms) but stores no PDF.
- Decision (recommended, for the architect to confirm): keep pdf-lib in the Worker as AD-12 states. Browser Rendering is not needed. Do not adopt the client-side react-pdf path: it leaves no stored file for the signed link or the AD-28 backup, and a template change would alter issued invoices (INV-16).
- Decision (recommended): ship Plus Jakarta Sans as static 400/700 TTF instances with `subset: true` (12 KB per PDF). pdf-lib embeds only the default instance of the variable font.
- Open question: CPU time on the deployed staging Worker (Workers Logs `cpuTime`) and the upload to the private Supabase `documents` bucket are not measured; both wait for spike 1's staging project.
- Open question: the real supplier street address and VAT number for the `settings` table.
- Open question: pdf-lib 1.17.1 is unmaintained (last published 2022). Accept it, or pin a maintained fork?
- Open question: SightHost issues credit notes by hand (its AD-16), while the spine's AD-9 issues one automatically when an `on_hold` order is refunded. Which applies here is a product choice, not a PDF one.
