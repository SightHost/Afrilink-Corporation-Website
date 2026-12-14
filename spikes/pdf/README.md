# Spike S3: tax invoice PDF in a Worker

Ticket: `_bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-tax-invoice-pdf-in-a-worker.md`.
Run on 2026-12-14 with wrangler 4.151.0, workerd 1.20261012.1, Node 24.19, pdf-lib 1.17.1,
@pdf-lib/fontkit 1.1.1, @react-pdf/renderer 4.9.2 (pdfkit 0.21.0, yoga-layout 3.2.1).

**Recommendation: keep AD-12 as written.** pdf-lib renders the one-page tax invoice inside the
Worker in about 3 ms with standard fonts and about 70 ms with embedded Plus Jakarta Sans. Both are
far below the 30 s Workers Paid CPU limit, so Browser Rendering is not needed. `@react-pdf/renderer`
(SightHost's approach) does not run in workerd, and rendering it in the browser does not meet AD-12
or INV-16.

## Comparison

| | A: pdf-lib in the Worker (AD-12) | B1: @react-pdf/renderer in the Worker | B2: @react-pdf/renderer in the browser (SightHost) |
|---|---|---|---|
| Runs | Yes, in workerd (`wrangler dev`) and Node | **No.** Two blockers, see below | Yes (measured in Node, the same engine) |
| CPU per render, standard fonts | workerd: median **3 ms**, p95 5, max 6 (n=100). First render in a fresh isolate 76 ms. Node CPU: 4.5–4.9 ms average | n/a | Node CPU: 24–30 ms average, first 140–156 ms |
| CPU per render, Plus Jakarta Sans | workerd: median **69 ms**, p95 103, max 139 (n=100). Node CPU: 75–86 ms average (subset), 89–119 ms (no subset) | n/a | Node CPU: 34–37 ms average |
| Output size | 2.8 KB (standard), 12.0 KB (Jakarta, subset), 100 KB (not subset) | n/a | 3.9 KB (Helvetica), 13.4 KB (Jakarta) |
| Bundle added | Worker: spike Worker minified 1,571 KiB / 639 KiB gzip, of which the two TTFs are 189 KiB. The current `worker/index.js` is 239 KiB / 65 KiB gzip. That leaves room under the 10 MB Paid limit | 2,373 KiB / 585 KiB gzip (unminified), but it does not start | Browser: 1,269 KiB minified / 464 KiB gzip, React excluded. Would be a lazy chunk in the account app |
| Font support | Standard 14 fonts (WinAnsi only, so text goes through `formatCents`, not `Intl`). TTF through fontkit with subsetting. Variable fonts embed only the default instance, so static 400/700 instances were cut with fontTools | n/a | TTF through `Font.register`. Auto-hyphenates long words ("pro-jects") unless disabled |
| iOS / Android viewing | A stored, ordinary PDF served with `content-type: application/pdf`. iOS Safari and Android Chrome open it with their built-in viewers (not tested on devices) | n/a | Blob URL + `<a download>`. SightHost reports it works on iOS Safari and Android Chrome (not tested here). It needs JS and the portal app, and does not work from an email link without the app |
| AD-12 fit | Matches it: rendered once from the snapshot, stored in the private bucket, never overwritten, served by a signed link | Would match, if it ran | **Does not match.** No stored PDF, so there is no file to sign a link to, nothing for AD-28's nightly backup to copy, and the email link needs the app |
| INV-16 fit | The stored bytes never change. A later template change only affects new documents | Same as A | **Weak.** The snapshot is immutable, but the document a buyer sees is re-rendered on every view, so a template, font or library change alters issued invoices. Rendering in the browser once and uploading would make the client author a tax document, which the server should not trust |
| SightHost reuse | Layout ideas only (title, address block, line table, totals). Code is not reusable: SightHost uses JSX components for react-pdf | Would reuse the component almost as is | Most reuse: `InvoicePdfDocument.tsx` structure and `pdf().toBlob()` download |

## Why B1 fails in workerd

1. **pdfkit reads its ICC profile through `import.meta.url`.** Default resolution picks pdfkit's
   Node build (`js/pdfkit.js`), and the bundled module has no `import.meta.url`. workerd refuses to
   start the Worker: `pdfkit cannot locate its sRGB ICC profile because import.meta.url is not
   available in this build`. Aliasing to the browser builds (`wrangler.reactpdf-browser.jsonc`)
   hits the same top-level call. A `define` of `import.meta.url` gets past it.
2. **yoga-layout compiles WebAssembly at runtime.** react-pdf's layout engine ships its Wasm as
   embedded base64 and calls `WebAssembly.instantiate(bytes)` on first render. Workers only allow
   Wasm imported as a precompiled module: `CompileError: WebAssembly.instantiate(): Wasm code
   generation disallowed by embedder`. Fixing this needs a patched yoga loader plus a patched
   `@react-pdf/layout` (which calls `loadYoga()` with no options). That means maintaining a fork of
   two packages, so it was not attempted inside the time box.

## SightHost differences to avoid copying

From `supabase/migrations/20260429120000_initial_schema.sql` and `memory/ad16_…md` in the reference
clone:

- Numbering uses `nextval` sequences, with separate `INV-YYYY-NNNNNN` and credit-note series.
  A rolled-back transaction leaves a gap, which AD-11 forbids. Afrilink uses one locked counter
  shared by `INV-` and `CN-`.
- Money is `numeric(12,2)`, and VAT is a float rate (`vat_rate`). AD-13 requires integer cents and
  `vat_rate_bp`.
- The PDF reads the live customer row (`billing_address_*`, `vat_number`) at render time.
  AD-12 snapshots buyer details at issue.
- The invoice row has a mutable `status`. Afrilink keeps payment state on the order and treats
  the document row as immutable.
- SightHost AD-16 makes credit notes staff-issued by hand. The spine's AD-9 issues a credit note
  automatically when an `on_hold` order is refunded. This is a product choice for the architect,
  not a PDF question.

## Signed link (check 3)

`worker/pdf/signed-link.js`: `sig = base64url(HMAC-SHA256(secret, "documents:<id>:<exp>"))`, with
`exp` in Unix seconds and a 90-day default. `crypto.subtle.verify` compares the signature in
constant time. Expiry is checked after the signature. Results under `wrangler dev`:

| Request | Result |
|---|---|
| Valid link | 200 `application/pdf` |
| `ttl=-60` (expired) | 410 `expired` |
| Signature changed | 403 |
| `exp` extended | 403 |
| Another document id with the same sig | 403 |
| No sig | 403 |

The purpose prefix (`documents:`) stops a signature made for an unsubscribe link (AD-14) from
being replayed on a document link.

## Files

- `worker/pdf/tax-invoice.js`: pdf-lib renderer and the `assertTaxFields` guard. It refuses a
  snapshot that lacks a SARS field, has buyer address or VAT number missing above R5,000, or has
  totals that are not the sum of the lines.
- `worker/pdf/money.js`: `vatFromGross` (AD-13 formula), `formatCents` (`R 10 950.00`), and
  `formatDate` in SAST.
- `worker/pdf/signed-link.js`: `signLink`, `verifyLink`.
- `worker/pdf/fonts/`: Plus Jakarta Sans Regular and Bold, static instances (wght 400 and 700) cut
  from google/fonts `ofl/plusjakartasans/PlusJakartaSans[wght].ttf`, with `OFL.txt`.
- `spikes/pdf/sample-invoice.js`: snapshot fixture, R10,950 incl. VAT, so the over-R5,000 fields
  apply. **The supplier street address and VAT number are placeholders.**
- `spikes/pdf/worker-pdflib.js` + `wrangler.pdflib.jsonc`: path A Worker (`/render`, `/bench`,
  `/link`, `/api/links/documents/:id`).
- `spikes/pdf/worker-reactpdf.js` + `wrangler.reactpdf.jsonc` / `wrangler.reactpdf-browser.jsonc`:
  path B Worker attempts.
- `spikes/pdf/invoice-reactpdf.js`, `render-reactpdf-node.mjs`: path B document and Node render.
- `spikes/pdf/bench-node.mjs`, `check-guards.mjs`: Node CPU benchmark and guard checks.
- Samples: `sample-pdflib-standard.pdf`, `sample-pdflib-jakarta.pdf`, `sample-reactpdf-jakarta.pdf`.

## Reproduce

```sh
node spikes/pdf/bench-node.mjs 200            # A: CPU per render, writes the pdf-lib samples
node spikes/pdf/check-guards.mjs              # A: SARS field guard, money rules
node spikes/pdf/render-reactpdf-node.mjs 30   # B2: CPU per render, writes the react-pdf sample
npx wrangler dev -c spikes/pdf/wrangler.pdflib.jsonc --port 8791 \
  --var LINK_SIGNING_SECRET:<32+ chars>
curl "http://127.0.0.1:8791/bench?font=jakarta&n=100"
curl "http://127.0.0.1:8791/link?id=INV-000123&ttl=-60"   # then fetch the url: 410
npx wrangler dev -c spikes/pdf/wrangler.reactpdf.jsonc          # B1: fails at startup
npx wrangler dev -c spikes/pdf/wrangler.reactpdf-browser.jsonc  # B1: starts, /render returns 500
```

## Measurement notes and gaps

- The workerd figures are `performance.now()` around each render inside one request. The spike
  Worker does no I/O, so wall time approximates CPU time. Deployed Workers coarsen timers, so the
  staging check must read `cpuTime` from Workers Logs instead. **The spike was not deployed**:
  there is no staging Worker yet.
- On Windows, `process.cpuUsage()` ticks in about 15.6 ms steps, so Node figures are averages
  over batches.
- With Jakarta, most of the time goes to fontkit parsing the 96 KB TTF on each render. pdf-lib
  cannot reuse a parsed font across documents. It does not matter for a cron job that renders one
  invoice per payment.
- Not done: uploading to the Supabase private `documents` bucket (spike 1's staging project does
  not exist yet), viewing on real iOS or Android devices, and PDF/A conformance.
- pdf-lib 1.17.1 was last published in 2022. It is stable, but it is no longer maintained.
