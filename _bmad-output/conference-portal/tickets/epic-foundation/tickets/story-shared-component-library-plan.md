---
title: 'Every page builds from one shared component library'
type: feature
ticket: '6'
created: '2026-12-14'
status: built
baseline_revision: 'baab05e36f5aec00cedcbc93464ffe1c4b4ce557'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: ['_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md', '_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md', '_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md']
warnings: [oversized]
deferred:
  - summary: >-
      On the GitHub Pages preview, deep links under /account, /admin and /checkin return the Pages 404 page, not the AD-22 "portal not available here" message; only the three shell root URLs show it.
    evidence: |-
      PortalShell shows the message on *.github.io, but Pages has no Worker to serve the shell for sub-paths and the build adds no 404 fallback for the app prefixes. Those paths also 404'd before this change. A site-wide 404.astro that recognises the app prefixes would close it; F0-REQ-18 covers only the Worker.
    location: >-
      src/apps/PortalShell.jsx
    severity: medium
---

<intent-contract>

## Intent

**Traces:** F0-REQ-14, F0-REQ-15, F0-REQ-16, F0-REQ-17, F0-REQ-18, INV-13, INV-14, INV-15

**Problem:** Corporate pages hand-roll buttons, inputs, card shells and modals (EXPERIENCE.md "Existing UI audit" A-1..A-12), orange buttons and orange text fail WCAG AA, there is no SAST-safe date control, and no guard stops new raw elements. `/account`, `/admin` and `/checkin` do not exist.

**Approach:** Create `src/ui` on React Aria Components with the DESIGN.md semantic tokens (Winston's core set plus DateField), migrate every corporate page and component onto it so a new raw-element guard passes, make `CTAButton` a thin wrapper, apply the two named contrast fixes, and add three prerendered app shells that the Worker serves for deep links. Corporate pages otherwise look the same.

## Boundaries & Constraints

**Always:** INV-13 (pages import buttons, form fields, modals, card shells and date fields only from `src/ui/index.js`). INV-14 (WCAG 2.2 AA in `src/ui`: text ≥ 4.5:1, navy label on orange fills, `#A84A0E` for orange text on light surfaces, visible focus ring). INV-15 (date components show and edit in `Africa/Johannesburg`, labelled "SAST", whatever the device zone; values are ISO strings convertible to UTC). Corporate page content, routes and appearance stay the same except the contrast fixes and the input outline/focus fixes that come with the `src/ui` input. Existing `/api` behaviour and the Worker's fall-through to static assets for every other path stay unchanged. Pins: react-aria-components ^1.23.0, @internationalized/date ^3.12.4, clsx ^2.1.1, tailwind-merge ^2.6.2 (v3 targets Tailwind 4; repo is 3.4). `src/ui` is `.jsx` with JSDoc, like the rest of `src/`.

**Never:** No business features, no portal screens beyond the shells, no wouter routes (E01/E05/E06 own them). Do not rebuild BookingModal's flow (E02 owns it); only swap its raw controls and overlay to `src/ui`. No outbox/audit (story 1.7). Do not create `.github/workflows/backup.yml` or `scripts/backup*` (story 1.8, another worktree). Do not edit `.github/workflows/deploy.yml`. Do not change the footer's orange background or its white text (brand decision, recorded as open). Never touch the unrelated modified `_bmad/` files; never `git add -A`; never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F0-REQ-15 | Raw element in a page | a file under `src/` (not `src/ui/`) containing `<button`, `<input`, `<select` or `<textarea`, or `createElement('button')` etc. | `npm run guards` exits non-zero, printing `path:line` and the element | — |
| F0-REQ-15 | Clean repo / inside `src/ui` | current repo after migration; raw `<button>` inside `src/ui/primitives/*` | guard exits 0 | — |
| F0-REQ-15 | Look-alikes | `<Button`, `<ButtonGroup`, `<inputs` text in a string, `.jsx` under `src/ui-old/` | `<Button`/`<inputs` not flagged; `src/ui-old/` is outside `src/ui` and is scanned | — |
| F0-REQ-16 | Primary button | `Button variant="primary"` and the `glass` orange variant | label navy `#040922` on `#F37121`, ratio ≥ 4.5 (6.74) | — |
| F0-REQ-16 | Every variant/tone | each Button variant, Badge tone, Alert tone, link text | fg/bg token pair ≥ 4.5:1; axe (jsdom) reports no violations on rendered components | — |
| F0-REQ-17 | DatePicker on a UTC device | `TZ=UTC`, value `2027-03-14` | shows `14/03/2027`-style en-ZA segments, label area shows "SAST"; editing day emits `YYYY-MM-DD` | — |
| F0-REQ-17 | DateTimePicker across midnight UTC | `TZ=UTC`, value `2027-03-14T01:00:00+02:00` | shows 14 March, `01:00`, "SAST" (not 13 March 23:00); emits ISO with `+02:00` | invalid/null value → empty field, `onChange(null)` when cleared |
| F0-REQ-18 | Deep links | `GET /admin/events/123`, `/account/x`, `/checkin/x` | 200, that app's shell HTML (`/admin/` → console shell) | — |
| F0-REQ-18 | Real asset under app path / root | `GET /admin/` ; a file that exists under an app path | served as the asset itself, unchanged | — |
| F0-REQ-18 | Other paths | `GET /about/`, `GET /api/nope` | unchanged: asset fall-through; 404 JSON envelope | — |

</intent-contract>

## Code Map

- `src/components/CTAButton.jsx` -- variants `orange|outline|outline-light|gold|ghost`, sizes `sm|md|lg|xl`, `icon` arrow default true, `href` → `<a>`; 26 importers, 81 `variant=` uses. Becomes a wrapper over `src/ui` Button keeping this API.
- `src/index.css` -- `.btn-glass*` (lines ~58-182; `.btn-glass` text white, `.btn-glass-orange` inherits white = contrast fail; `:focus-visible` gold ring = fails on white), `.form-input` (gold focus, `#D1D1D1` border), dead `.btn-primary`, `.eyebrow` uses `text-afrilink-orange`.
- `tailwind.config.js` -- `afrilink.*` brand colours, `rounded-form`, `shadow-card`/`card-hover`. Add a preset from `src/ui/tokens`.
- Raw elements today (guard targets): `src/components/` AfricaMap 2, BookingModal 10, CookieBanner 3, CTAButton 1, DocPreviewModal 4, EventCountdown 1, EventGalleryModal 4, EventsReel 1, Footer 21, GovernanceDocCard 2, InvestmentTemplate 3, LegalModal 2, Navbar 9, QuickSearchModal 2, SubNavPill 1; `src/views/` AboutGallery 2, About 2, AboutShareholders 1, Contact 7, Events 1, GovernanceBbee 1, GovernanceCompliance 1, GovernanceLabour 1, Governance 2, Home 1, Investments 1.
- Modals (A-6): `BookingModal.jsx`, `DocPreviewModal.jsx`, `EventGalleryModal.jsx`, `LegalModal.jsx`, `QuickSearchModal.jsx`, lightbox in `AboutGalleryPage.jsx`. Card shells (A-1): file:line list in EXPERIENCE.md "Existing UI audit". Orange-text uses: ~175 `text-afrilink-orange` across `src/`.
- `src/pages/[...route].astro` + `src/layouts/BaseLayout.astro` -- prerender pattern; `App` hydrated with `client:load`. Shell pages copy this pattern.
- `worker/index.js` -- Hono app, `new Hono({ strict: false })`, `app.notFound(notFound)`. `worker/middleware/errors.js` `notFound`: `/api*` → envelope, else `c.env.ASSETS.fetch(c.req.raw)`. Tests in `worker/index.test.js` pass their own `env` (fake `ASSETS` possible); helpers in `worker/test/helpers.js`.
- `wrangler.jsonc` -- `assets.run_worker_first: ["/api/*"]`, `html_handling: auto-trailing-slash`, no `not_found_handling`.
- `vitest.config.js` -- Workers pool only, `include: worker/**/*.test.js`. UI tests need a separate jsdom setup.
- `package.json` -- `guards` runs `scripts/check-system-client.mjs`; `test:guards` = `node --test "scripts/*.test.mjs"`. `.github/workflows/ci.yml` job `guards` runs both; job `test` runs build + `npm test`.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` / lock -- add deps react-aria-components, @internationalized/date, clsx, tailwind-merge@2; devDeps jsdom (or happy-dom), @testing-library/react, @testing-library/dom, axe-core. Scripts: `guards` runs both guard scripts; `test` runs Worker tests then UI tests (e.g. `vitest run && vitest run --config vitest.ui.config.js`, or one `projects` config if the Workers pool allows it).
- [x] `src/ui/tokens/colors.js` + `src/ui/tokens/tailwind-preset.js` -- DESIGN.md raw additions (`orange-strong #A84A0E`, `orange-tint`, `grey-strong`, status pairs) and semantic roles as Tailwind colours; `tailwind.config.js` uses the preset (existing `afrilink.*` unchanged, plus `afrilink.orange-strong`).
- [x] `src/ui/lib/cn.js` (clsx + tailwind-merge, configured so custom `text-label`/`shadow-card` classes merge correctly), `src/ui/lib/dates.js` (`SAST = 'Africa/Johannesburg'`, ISO ↔ `CalendarDate`/`ZonedDateTime` helpers, emit `+02:00` ISO).
- [x] `src/ui/primitives/` -- `Button` (RAC Button / Link for `href`; variants primary, secondary, outline, ghost, destructive, link, glass-orange, glass-light, glass-dark, glass-gold, plain; sizes; `loading`, `iconOnly` requires `aria-label`; forwards `ref`, `className`, `onPress` and maps legacy `onClick`), `Card` (+ Header/Body/Footer/Media; `as`; `className` merges), `Field` family (`FormField`, `TextInput`, `Textarea`, `Select`, `Checkbox`, `Radio`/`RadioGroup` on RAC; 44px+, 16px text, `border-input` outline, navy focus ring), `Dialog` (RAC `ModalOverlay`/`Modal`/`Dialog`, controlled `isOpen`/`onOpenChange`, `isDismissable`, overlay/panel `className`), `Table` (RAC Table wrapper), `Badge`, `Alert`, `Spinner`, `EmptyState`. Export variant class maps (`buttonVariants`, `badgeTones`, `alertTones`) for the contrast test.
- [x] `src/ui/dates/` -- `DateField`, `DatePicker` (value `YYYY-MM-DD`), `DateTimePicker` (ISO with offset, `granularity` minute, `hourCycle` 24) on RAC with `@internationalized/date`, `en-ZA` locale via `I18nProvider`, SAST suffix in the label area, hint/error, `minValue`/`maxValue`.
- [x] `src/ui/index.js` -- the one barrel.
- [x] `src/components/CTAButton.jsx` -- thin deprecated wrapper over `Button`, same props and look (orange → glass-orange with navy label).
- [x] `src/index.css` -- `.btn-glass-orange` text navy; glass focus ring navy on light glass variants, gold on dark; delete dead `.btn-primary`; `.form-input` removed once unused; `.eyebrow` orange-strong where it sits on light surfaces (add a dark-surface variant if needed).
- [x] `src/components/**`, `src/views/**`, `src/App.jsx` -- replace every raw `<button>/<input>/<select>/<textarea>` with `src/ui` components (use `variant="plain"` + existing classes where no semantic variant matches, so the look is unchanged); hand-rolled card shells → `Card` keeping their radius/padding classes; the six modals → `Dialog` keeping overlay opacity, panel layout and animation classes; text on orange fills (selected pills A-4, orange rectangles A-3) → navy; `text-afrilink-orange` (incl. `hover:`/`group-hover:`) used as text on light surfaces → `text-afrilink-orange-strong`; keep plain orange on navy/ink/photo backgrounds and for decorative icons and fills. Preserve behaviour: modal close on Esc/backdrop, `stopPropagation` cases, form submit, keyboard handlers.
- [x] `scripts/check-ui-guard.mjs` + `scripts/check-ui-guard.test.mjs` -- scan `src/**/*.{js,jsx,ts,tsx,astro,mjs}` outside `src/ui/`; flag `<(button|input|select|textarea)\b` and `createElement('…')` of them; print `path:line element`; exit 1 on any. node:test covers each matrix row (temp dirs, root passed as argument).
- [x] `src/apps/{account,console,checkin}/App.jsx` + `src/pages/{account,admin,checkin}/index.astro` -- prerendered shells (BaseLayout, `client:load`), built from `src/ui`, each with a distinct heading ("Afrilink account", "Afrilink event console", "Afrilink check-in") and a short "coming soon" body; on `*.github.io` they show "The portal is not available on this preview site."
- [x] `worker/routes/shells.js` + `worker/index.js` + `wrangler.jsonc` -- `run_worker_first` adds `/account`, `/account/*`, `/admin`, `/admin/*`, `/checkin`, `/checkin/*`; for a GET/HEAD under an app prefix, return the asset if it exists, else the app's `/<prefix>/` shell (status 200). Other behaviour unchanged.
- [x] Tests -- `worker/shells.test.js` (Workers pool, fake `ASSETS`) for the F0-REQ-18 rows; `src/ui/**/*.test.jsx` (jsdom) for F0-REQ-16 (token contrast over exported variant maps + axe on rendered Button/Field/Dialog/Badge/Alert, colour-contrast rule disabled because jsdom has no layout) and F0-REQ-17 (`process.env.TZ = 'UTC'` asserted via `Intl.DateTimeFormat().resolvedOptions().timeZone`), plus Button press/`href`/`loading` behaviour.
- [x] `.github/workflows/ci.yml` -- comment in `guards` job updated; `test` job already runs `npm test` (now includes UI tests).
- [x] Bundle size -- record the largest `dist/_astro` JS chunk sizes before (App 325 KB, client 213 KB raw) and after in Implementation Notes (AD-21).

**Acceptance Criteria:**
- F0-REQ-14, INV-13: WHEN `npm run guards` runs on the migrated repo, it shall exit 0, and no file under `src/components`, `src/views` or `src/apps` shall define its own modal overlay or card shell instead of `src/ui` `Dialog`/`Card`.
- F0-REQ-14: WHEN `npm run build` runs, every existing route shall build, and each page's visible text shall equal the baseline build's text.
- F0-REQ-16, INV-14: WHEN a visitor views a corporate page, orange buttons and selected pills shall show navy labels and orange text on light surfaces shall render `#A84A0E`.
- F0-REQ-18: WHEN `/account/x`, `/admin/x` or `/checkin/x` is requested, the Worker shall return the matching shell with status 200.

## Implementation Notes

- **Library.** `src/ui` holds tokens (`colors.js`, `tailwind-preset.js`, used by `tailwind.config.js` via `presets`), `lib/cn.js`, `lib/dates.js`, `lib/forms.js` (`postHiddenForm`, so `eventsApi.startCheckout` no longer calls `createElement('input')` outside src/ui), primitives (Button, Card + slots, FormField/FieldParts/TextInput/Textarea/Select/Checkbox/RadioGroup/Radio, Dialog/DialogTitle, Table, Badge, Alert, Spinner, EmptyState) and dates (DateField, DatePicker, DateTimePicker). One barrel: `src/ui/index.js`.
- **Button.** React Aria `Button`/`Link`; `onClick` is an alias of `onPress` and receives a PressEvent. RAC does not forward `title` or `tabIndex`: `title` is set on the element through the ref; call sites use `excludeFromTabOrder` instead of `tabIndex={-1}` (EventsReel).
- **Glass.** `buttonVariantSurfaces` names the fill behind glass/link/ghost variants for the contrast test. `.btn-glass-orange` label is navy; focus ring navy on light glass, gold on dark glass. `.btn-primary` and `.form-input` deleted; `.eyebrow` is orange-strong with `.eyebrow-on-dark` for navy/ink heroes.
- **Migration.** Every raw control in `src/components`, `src/views` replaced (plain variant + original classes where no semantic variant fits); the six modals are `Dialog` (manual Esc/scroll-lock/backdrop code removed; BookingModal blocks dismissal while submitting); card shells are `Card` (`variant="plain"` where the old shell had no border/shadow). `text-afrilink-orange` on light surfaces → `text-afrilink-orange-strong` (~130 uses); the 44 remaining plain-orange uses are icons or text on navy/ink. Text on orange fills → navy (selected pills, orange badges, BbeePage/LabourPage rectangles, LegalModal/DocPreview/GovernanceDocCard buttons, InvestmentTemplate banner, organogram subsidiary boxes, CookieBanner accept). TicketPage "Checked in" and the emerald status pills are `Badge tone="success"`; BookingModal error is `Alert tone="danger"`.
- **Shells.** `src/apps/{account,console,checkin}/App.jsx` render `src/apps/PortalShell.jsx` (Card, Badge, Button); `*.github.io` check runs after hydration so prerendered HTML is identical everywhere. `worker/routes/shells.js` mounted at `/` in `worker/index.js`; `run_worker_first` lists the six app paths.
- **Tests.** `vitest.ui.config.js` (jsdom, TZ=UTC); `npm test` runs Worker then UI tests. `npm run test:ui` added.
- **Verification (2026-12-14).** `npm run guards` ok (both); `npm run test:guards` 26/26; `npm test` Worker 100/100 (incl. 13 shell tests), UI 68/68; `npx oxlint` exit 0 (warnings only, all pre-existing kinds: unused imports, set-state-in-effect, only-export-components); `npm run build` 33 pages incl. `dist/{account,admin,checkin}/index.html`; visible text of all 31 baseline `index.html` files identical to `dist-before`. Throwaway jsdom runs of the real App (QuickSearch Ctrl+K/Esc, Contact submit, B-BBEE certificate dialog, gallery, BookingModal radios/quantity/submit/alert/Esc) passed and were deleted. No browser screenshots were taken.
- **Bundle size (AD-21).** Before: `App` 325,372 B (74.7 KB gz), `client` 212,865 B (65.7 KB gz) — total ~538 KB raw / ~140 KB gz. After: `App` 321,298 B (73.2 KB gz), new shared `ui` chunk 241,683 B (73.7 KB gz: React Aria button, overlay, field, select/listbox/popover code), `client` 209,084 B (64.8 KB gz), `react-dom` 12,201 B — total ~784 KB raw / ~215 KB gz on every corporate page (+~75 KB gz). Date and table code is tree-shaken out of the corporate bundle. The corporate site is one `client:load` island, so every page pays for Select/ListBox (used only on Contact); splitting islands or lazy-loading the Contact form would recover part of it.

## Plan Change Log

- Contrast test reads fills for glass/link/ghost variants from an exported `buttonVariantSurfaces` map, because those fills are drawn by CSS, not a `bg-*` class.
- `src/ui/lib/forms.js` (`postHiddenForm`) added so the PayFast hidden form is built inside src/ui; the guard flags `createElement('input')`.
- DateField range test uses `validationBehavior="aria"` (RAC's default `native` shows range errors only on submit).

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 7 findings — high 1, medium 5, low 0, false 0, maybe-false 0 (one medium deferred)
- findings:
  - `[high]` `[patch]` `worker/routes/shells.js` forwarded client headers to the shell fetch; a revalidating reload (If-None-Match) got 304, `!shell.ok` returned the 404; Range gave a 206 relabelled 200 — 304 now passed through, Range/If-Range dropped; two tests added in `worker/shells.test.js`.
  - `[medium]` `[patch]` `plain` Button always used the navy focus ring, invisible on navy (BookingModal header close, DocPreviewModal Print/Close, EventGalleryModal controls, InvestmentTemplate back/share) — call sites add `data-[focus-visible]:outline-focus-ring-inverse` (tailwind-merge lets it win); test added.
  - `[medium]` `[patch]` `transition-colors duration-200` in Button `base` overrode `.btn-glass`'s transform/box-shadow transition, so every CTA's hover lift jumped — transition now only on solid variants; test added.
  - `[medium]` `[patch]` InvestmentTemplate banner eyebrow still gold on orange (~2:1, F0-REQ-16) — now navy.
  - `[medium]` `[patch]` DatePicker/DateField placeholder and calendar "today" followed the device zone (INV-15) — `placeholderValue={today(SAST)}`, today ring computed against `today(SAST)`; UTC test at 01:30 SAST added.
  - `[medium]` `[patch]` `isoToCalendarDate` accepted any date-prefixed string and took the UTC date of instants — strict `YYYY-MM-DD`, instants converted through `isoToZoned` to the SAST date; tests added.
  - `[medium]` `[defer]` GitHub Pages deep links under the app prefixes show the Pages 404, not AD-22's "portal not available" message — not required by F0-REQ-18 and those paths 404'd before; recorded in `deferred`.

## Design Notes

- **`plain` variant.** Marketing compositions (navbar toggles, footer link-buttons, carousel arrows, filter pills) have one-off looks. They use `Button variant="plain"`: RAC press handling, focus ring, no colours, so the call site keeps its classes and looks identical. New portal code uses the semantic variants; `plain` is the migration path, named in the barrel JSDoc as marketing-only.
- **`onClick` mapping.** RAC `usePress` stops propagation of press events. Button maps a legacy `onClick(e)` prop to `onPress`; where a call site relies on the native event (`e.stopPropagation()`, `e.preventDefault()`, reading `e.currentTarget`), adapt the call site rather than the primitive. Form `type="submit"` must still submit the form.
- **Contrast test, not browser axe.** axe's colour-contrast rule needs layout and real CSS, which jsdom lacks and CI has no browser. Components build classes from token names (`bg-action-primary text-on-action-primary`); the test parses each exported variant's `bg-*`/`text-*` classes, looks up hex in `colors.js`, and asserts WCAG ratio ≥ 4.5. axe still runs in jsdom for names, roles and ARIA.
- **Shell serving.** Worker: try `env.ASSETS.fetch(request)`; on 404 fetch `new URL('/<prefix>/', request.url)` and return it with status 200. The shell `index.html` is served under the deep-link URL; asset URLs in Astro output are absolute, so they resolve.
- **Guard scope** is exactly F0-REQ-15's four elements. EXPERIENCE.md's longer list (palette colours, `toLocaleDateString`, `btn-glass`) is not enforced in F0.

## Verification

**Commands:**
- `npm run guards` -- expected: both guards ok, exit 0
- `npm run test:guards` -- expected: all node:test cases pass, including the UI guard cases
- `npm test` -- expected: Worker tests (incl. shell deep-link tests) and UI tests (contrast, axe, SAST) pass
- `npx oxlint` -- expected: 0 errors
- `npm run build` -- expected: success; `dist/account/index.html`, `dist/admin/index.html`, `dist/checkin/index.html` exist
- Compare visible text of every `dist/**/index.html` against the baseline copy at `C:/Users/User/AppData/Local/Temp/claude/s/510731006067/scratchpad/dist-before` (strip tags/scripts; expect identical text apart from the new shell pages)

**Manual checks (if no CLI):**
- Put `<button>` in a `src/views` file temporarily: `npm run guards` fails naming it; remove it.
- If a browser tool is available, compare screenshots of home, events, contact and a governance page before/after; only orange text shade, navy button labels and input outlines may differ.

## Auto Run Result

Status: built

**Summary:** `src/ui` ships on React Aria Components with the DESIGN.md semantic tokens: Button, Card, Field family (TextInput, Textarea, Select, Checkbox, RadioGroup/Radio), Dialog, Table, Badge, Alert, Spinner, EmptyState, and the dates DateField, DatePicker and DateTimePicker (SAST, en-ZA, ISO `+02:00`). Every corporate page and component is on `src/ui`: 86 raw controls, six modals now on `Dialog`, and card shells now on `Card`. `CTAButton` is a thin wrapper. Contrast fixes: navy labels on orange fills, and `#A84A0E` for orange text on light surfaces. The raw-element guard (`scripts/check-ui-guard.mjs`) is in `npm run guards`. Prerendered shells for `/account`, `/admin` and `/checkin` exist, and the Worker serves them for deep links.

**Files:** `src/ui/**` (library, tokens, tests); `src/components/**`, `src/views/**`, `src/index.css`, `src/lib/eventsApi.js` (migration, contrast); `tailwind.config.js` (token preset); `src/apps/**`, `src/pages/{account,admin,checkin}/index.astro` (shells); `worker/routes/shells.js`, `worker/index.js`, `worker/shells.test.js`, `wrangler.jsonc` (deep links); `scripts/check-ui-guard{,.test}.mjs`; `vitest.ui.config.js`; `package.json`/lock; `.github/workflows/ci.yml` (comments).

**Review:**
- 6 patches applied: 1 high and 5 medium.
- 1 deferred: GitHub Pages deep-link message, medium.
- 0 rejected.

**Follow-up review recommended:** true. A high was patched, and the 304 pass-through for deep-link reloads is proven only against the fake `ASSETS` and one `wrangler dev` run of plain GETs. It has not been checked against Cloudflare's real asset revalidation on staging.

**Verification:**
- `npm run guards`: both guards ok.
- `npm run test:guards`: 26/26.
- `npm test`: Worker 102/102 and UI 73/73.
- `npx oxlint`: exit 0, warnings only.
- `npm run build`: 33 pages, including the three shells. No secret names in `dist/`.
- Visible text of all 31 baseline pages matches the baseline build exactly.
- `wrangler dev`:
  - `/admin/events/123`, `/account/x` and `/checkin/x` each return 200 with their shell.
  - `/admin` returns 307 to `/admin/`.
  - `/about/` returns 200, the asset.
  - `/api/nope` returns 404.
- Chrome screenshots before and after (home, contact, governance/bbee): identical apart from navy labels on orange buttons, pills and the cookie Accept, and the orange-strong text.

**Residual risks:**
- Contact form inputs are now 44px tall instead of 50px, with a darker outline and a navy focus ring. These follow DESIGN.md but are a visible change beyond the two named contrast fixes.
- JS per page grew by about 75 KB gzipped, to about 215 KB gzipped (a shared React Aria chunk). The site is one `client:load` island.
- Open colour decisions:
  - The footer and the InvestmentsPage partner section keep white on orange.
  - The organogram's subsidiary boxes now use navy text.
- Remaining contrast failures in this area are left as they are: `text-emerald-400` on cream in DocPreviewModal, and white icons on orange tiles.
- DocPreviewModal and LegalModal now close on a backdrop click. Opening the legal modal from BookingModal stacks two dialogs; this has not been exercised in a browser.

## Code Review

### 2026-12-29

> **Code review complete.** 2 `decision-needed`, 12 `patch`, 2 `defer`, 2 rejected.

Level: medium (two-pass reviewers, 7 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 6f33a87.

- [x] [Review][Patch] (applied 2026-12-29, uncommitted) (decided 2026-12-29: add `noindex` meta and an `X-Robots-Tag: noindex` header on the shells) Portal shells are indexable and answer 200 for every URL under `/account`, `/admin` and `/checkin` — `serveShell` [worker/routes/shells.js:28] returns the shell for any non-asset path, and the shell pages carry the corporate metadata with no `noindex`. Options: (1) add `noindex` meta and an `X-Robots-Tag: noindex` header on the shells; (2) option 1 plus 404 for unknown file-like paths; (3) leave as is. Recommended: 1 — small, and it keeps client-side routing intact.
- [ ] [Review][Patch] (decided 2026-12-29: navy icons on orange tiles, PRD INV-14 and OQ-17) White icons on orange tiles [src/views/GovernanceBbeePage.jsx:70] [src/views/InvestmentsPage.jsx:146]
- [ ] [Review][Patch] (decided 2026-12-29: navy text on the orange footer, PRD INV-14 and OQ-17) [Spec conflict] Footer link-buttons keep white text on the orange footer (2.92:1 per `src/index.css:122`) — F0-REQ-16 and INV-14 bind, but the plan keeps this as an open brand decision [src/components/Footer.jsx:43]. Options: (1) navy text on the orange footer; (2) darker footer fill; (3) accept and record a brand exception to INV-14. Recommended: 1 — matches the navy-on-orange rule already applied to buttons and badges.
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Raw-element guard fails open: `checkUiGuard` catches any `walk()` error and returns no problems, so CI prints ok [scripts/check-ui-guard.mjs:60]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `TextInput variant="plain"` removes the focus indicator with no replacement; the quick search box uses it [src/ui/primitives/Field.jsx:108]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `Button` `loading` sets no `aria-busy`, and in the `href` branch a loading link still navigates, against its JSDoc and EXPERIENCE.md [src/ui/primitives/Button.jsx:147]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `Select` shows no invalid border: `data-[invalid]` classes sit on the trigger button, but React Aria sets `data-invalid` on the Select root [src/ui/primitives/Field.jsx:153]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `DateField` passes `isDateUnavailable` through `...rest`, so the callback receives a `CalendarDate`, not the documented 'YYYY-MM-DD' string [src/ui/dates/DateControls.jsx:99]
- [ ] [Review][Patch] `DateTimePicker` with `name` submits `2027-03-14T09:00:00+02:00[Africa/Johannesburg]` in a native form post, not a UTC-convertible ISO value (F0-REQ-17); latent, no caller passes `name` [src/ui/dates/DateControls.jsx:158]
- [ ] [Review][Patch] Click-only `Card`/`div` controls are not keyboard-operable (INV-14); Quick Search results cannot be reached inside the focus-trapped dialog [src/components/QuickSearchModal.jsx:116]
- [ ] [Review][Patch] Migrated interactive views have no test: ContactPage, QuickSearchModal, EventGalleryModal, EventsPage [vitest.ui.config.js:12]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Lightbox close button on a black surface keeps the navy focus ring (missing `outline-focus-ring-inverse`) [src/views/AboutGalleryPage.jsx:139]
- [ ] [Review][Patch] `Card` `as` accepts any element, so `<Card as="button">` bypasses the guard; EXPERIENCE.md limits it to article, section, div [src/ui/primitives/Card.jsx:28]
- [ ] [Review][Patch] Orange glass buttons hand-write `btn-glass btn-glass-orange` on `variant="plain"` where the `glass-orange` variant exists (CookieBanner, LegalModal, DocPreviewModal, GovernanceDocCard, AfricaMap) [src/components/CookieBanner.jsx:37]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Stale header comment: the Worker also serves the three portal shells [wrangler.jsonc:2]
- [x] [Review][Defer] Focused empty date segment probably renders #5A5E6E on #040922 (about 3.05:1) [src/ui/dates/DateControls.jsx:34] — deferred: PLAUSIBLE; settle in a browser or the compiled CSS on a focused empty segment
- [x] [Review][Defer] Targets below the 44px floor: Radio rows, Alert dismiss (24px), Select options (40px); date pickers about 62px tall [src/ui/primitives/Field.jsx:234] — deferred: PLAUSIBLE; settle with a browser layout check

Rejected:
- BookingModal look changed beyond contrast fixes — the file no longer exists at HEAD (replaced by `src/views/EventCheckoutPage.jsx`).
- GroupOrganogram raw button-styled anchors — gone at HEAD.
