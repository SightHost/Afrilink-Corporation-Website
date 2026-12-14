---
title: "Afrilink Conference Portal — UX system"
template: ux-system
label: "System UX Design"
version: 1.0.0
status: final
created: "2026-12-08"
updated: "2026-12-08"
companions: [DESIGN.md, EXPERIENCE.md]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md
  - tailwind.config.js
  - src/index.css
  - src/components/
  - src/views/
  - src/lib/eventsApi.js
  - public/brand/
  - c:/Users/User/Documents/GitHub/Afrilink-telecoms/packages/ui (read-only reference)
---

# Afrilink Conference Portal — UX system

## Table of Contents

- [Design brief and foundation](#design-brief-and-foundation): scope, form factor, posture, inputs
- [Visual identity and tokens](#visual-identity-and-tokens): brand kept, contrast fixes added
- [Information architecture](#information-architecture): five surfaces, four shells
- [Component and state patterns](#component-and-state-patterns): the one shared library (`INV-13`), date pickers, audit
- [Interaction and accessibility](#interaction-and-accessibility): WCAG 2.2 AA floor
- [Key system flows](#key-system-flows): flows against `UJ-1`..`UJ-6`
- [Artifacts and handoffs](#artifacts-and-handoffs): files, next steps
- [Proposed PRD changes](#proposed-prd-changes): edits for John to consider
- [Open questions](#open-questions): owners and triggers
- [Assumptions](#assumptions): judgment calls made without a person present

## Design brief and foundation

The two contracts are [DESIGN.md](DESIGN.md) (visual tokens) and [EXPERIENCE.md](EXPERIENCE.md) (IA, component library, states, accessibility, flows). They win on conflict with any mock.

- **Parent:** [Conference Portal PRD](../prd-conference-portal/prd-conference-portal.md) (draft), especially universal components (`INV-13`), journeys `UJ-1`..`UJ-6` and epics `E01`–`E08`.
- **Form factor:** responsive web in the existing Astro + React codebase. `/checkin` is phone-first.
- **Posture:** extend the existing brand (no new brand layer) and build one component library at `src/ui/` on React Aria Components. Today's code has one shared button (`CTAButton`) and one date badge; everything else is hand-rolled per page.
- **Accessibility:** WCAG 2.2 AA, because the user asked for per-component accessibility rules and the portal takes payments from the public.

## Visual identity and tokens

Settled in [DESIGN.md](DESIGN.md):

- Brand values unchanged: Afrilink orange `#F37121`, navy `#040922`, gold, cream, butter, greys, Plus Jakarta Sans, pill buttons, 6px form radius, the two card shadows.
- Added: a semantic role layer and these measured fixes:
  - Navy label on orange buttons (6.74:1), replacing white (2.92:1).
  - `orange-strong` `#A84A0E` for orange text and links (5.75:1).
  - `grey-strong` `#8A8D99` input outlines (3.31:1).
  - A navy focus ring with a gold halo.
  - Six status tone pairs (each at least 5.86:1).
  - Three full-screen check-in verdict colours.
- Two type ramps: the existing marketing scale and a new, denser application ramp (16px body, 16px inputs).
- One card radius (12px), one modal radius (16px).

## Information architecture

Settled in [EXPERIENCE.md#information-architecture](EXPERIENCE.md#information-architecture): public site (`SiteShell`), delegate portal and company booker (`PortalShell` under `/account`, left sidebar), organiser console (`AdminShell` under `/admin`, left sidebar); both follow the main website's design language (2026-12-14 decision), check-in app (`CheckinShell` under `/checkin`). Checkout moves from a modal to a stepped page. Modals stack one deep.

## Component and state patterns

Settled in [EXPERIENCE.md#component-library](EXPERIENCE.md#component-library), [#component-contracts](EXPERIENCE.md#component-contracts), [#date-and-time-components](EXPERIENCE.md#date-and-time-components), [#state-patterns](EXPERIENCE.md#state-patterns) and [#existing-ui-audit](EXPERIENCE.md#existing-ui-audit).

- The library is about 50 components in 6 tiers. A lint guard fails the build when a page writes its own button, input, modal, card shell, date input or palette colour.
- Dates and times are edited and shown in SAST with `en-ZA` formats. Sales-window and early-bird rules are enforced in the pickers.
- The audit lists 13 duplication and contrast findings with file and line references.

## Interaction and accessibility

Settled in [EXPERIENCE.md#interaction-primitives](EXPERIENCE.md#interaction-primitives) and [#accessibility-floor](EXPERIENCE.md#accessibility-floor):

- Press events across mouse, touch and keyboard.
- No optimistic updates for money, tickets or check-in.
- 44px targets, and 64px in `/checkin`.
- Visible focus, text errors and polite announcements.
- Check-in verdicts use colour, icon, word and vibration.

## Key system flows

[EXPERIENCE.md#key-flows](EXPERIENCE.md#key-flows):

| Flow | Journey | Epics |
|---|---|---|
| Buy two named tickets | `UJ-1` | E02 |
| Company books by EFT, names later | `UJ-2` | E03 |
| Refund request | `UJ-3` | E04 |
| Set up and run the event | `UJ-4` | E06 |
| Finance matches an EFT payment | `UJ-2` | E03, E06 |
| Admit at the door | `UJ-1` | E05 |
| Returning delegate and archive | `UJ-5`, `UJ-6` | E07, E08 |

Every journey `UJ-1`..`UJ-6` has a flow.

## Artifacts and handoffs

- No mockups were rendered (headless run). Each `ux-epic` should render its key screens from these contracts. The highest-value first render is a `src/ui` component gallery page covering every variant and state.
- No external design-tool handoff was made.
- Next: Winston (architect) confirms the React Aria Components base, TypeScript in `src/ui`, and the lint guard. `E01` then builds the `src/ui` foundation (tokens, primitives, shells) before its own screens. [ASSUMPTION: the foundation rides in `E01`, see the PRD change P-2.]

## Proposed PRD changes

For John (`bmad-agent-pm`) to accept or reject. Nothing here edits the PRD.

| # | What | Where in the PRD | Why |
|---|---|---|---|
| P-1 | Widen `INV-13` to name all repeated UI and add the enforcement. Suggested text: "The portal shall build every button, card, form field, date picker, modal, table, status badge, toast, empty, loading and error state, and checkout stepper from the shared library at `src/ui`. IF a page defines its own version of one of these, THEN the lint check shall fail the build." | [Invariants](../prd-conference-portal/prd-conference-portal.md#invariants), `INV-13` | The current wording covers four components, and the user named more. The current wording also gives no testable way to check it. |
| P-2 | Add a capability `CAP-11 — Shared UI library` owned by `E01`, with "Done when: the `src/ui` foundation, shells and lint guard exist and My Tickets uses only `src/ui` exports" | [Capabilities Matrix](../prd-conference-portal/prd-conference-portal.md#capabilities-matrix), [E01](../prd-conference-portal/prd-conference-portal.md#e01-accounts-roles-and-my-tickets) | Every epic needs the library first. Without an owner, each epic would start its own copy. |
| P-3 | Add `INV-14 — Accessibility`: "Every portal surface shall meet WCAG 2.2 AA." | Invariants | The user asked for accessibility rules. Today's brand buttons fail contrast (white on orange is 2.92:1). |
| P-4 | Add `INV-15 — SAST times`: "The portal shall show and accept every event, sales-window and early-bird time in SAST (`Africa/Johannesburg`), whatever time zone the browser is set to." | Invariants; also the Ticket type row in [Shared nouns](../prd-conference-portal/prd-conference-portal.md#shared-nouns-and-seams) | Organisers or bookers abroad would otherwise set wrong sales windows. |
| P-5 | State the window rules on Ticket type: the sales window closes at or before event start; early-bird windows sit inside the sales window and do not overlap | Shared nouns, Ticket type | The pickers enforce these. The PRD should own the rule, not the UI. |
| P-6 | Change `UJ-1` step 2 to say checkout names a delegate per ticket, then add "on a stepped checkout page that replaces the booking modal" to `E02` Delivers | [Journeys](../prd-conference-portal/prd-conference-portal.md#journeys), [E02](../prd-conference-portal/prd-conference-portal.md#e02-individual-registration-and-checkout) | Several named delegates, consent and a promo code do not fit the current modal on a phone. |
| P-7 | Add finance's EFT matching as its own journey step or `UJ-7`, and the check-in staff steps (needs a name, already in, void, manual search) as `UJ-8` | Journeys | Finance and check-in staff are users in the PRD but have no journey of their own. Their screens carry the riskiest states. |
| P-8 | Add a "brand contrast fix" line to "What changes in the current system": orange buttons get navy labels, and orange text gets the darker orange `#A84A0E` | [Scope and non-goals](../prd-conference-portal/prd-conference-portal.md#scope-and-non-goals) | The change is visible on today's marketing pages, so Afrilink should agree to it on purpose. |

## Open questions

| Question | Owner | Revisit when |
|---|---|---|
| Orange buttons: navy label on brand orange (chosen), or white label on a darker orange `#A84A0E`? | Afrilink brand owner (to be named) | Before `E01` builds `Button` |
| Is the marketing site (Footer in white on orange, selected pills) migrated to the contrast fixes in this initiative, or later? | Afrilink, with John | When `E01` is sliced |
| Does `/checkin` work offline (`OQ-8`)? The verdict states are ready for both answers. | `E05`, event team | Before `E05` starts |
| Does a ticket admit once per day or once per event (`OQ-14`)? This changes the "already in" verdict wording. | `E05`, event team | Before `E05` starts |
| Is React Aria Components acceptable for bundle size on public pages? | Winston (architect) | During `E01` planning |
| Is `ZAR` shown as `R 4 500,00` (`en-ZA` default, as today) or `R4,500.00`? | Afrilink finance | Before `E02` |

## Assumptions

- Headless run: no person confirmed any choice below.
- **Library base:** React Aria Components for all interactive primitives, not only dates. Affects EXPERIENCE.md Headless base decision.
- **Language:** `src/ui` is written in TypeScript; pages may stay `.jsx`.
- **Code location:** the library lives at `src/ui/` in this repo, not as a separate package. `CTAButton` stays as a deprecated alias of `Button` during migration.
- **Primary button:** primary buttons keep the brand orange fill and switch the label to navy for contrast.
- **Accessibility standard:** WCAG 2.2 AA is the floor, because of the user's request and public payments.
- **Routes:** routes under `/account`, `/admin` and `/checkin` are proposals. Epics may rename leaf routes.
- **Checkout:** checkout becomes a stepped page and the booking modal retires.
- **Offline My Tickets:** My Tickets keeps the last-loaded QR codes for offline use at the door (`E01`).
- **Storage:** date-times cross the API as ISO 8601 with `+02:00` and are stored as `timestamptz`.
- **Calendar week:** the calendar week starts on Sunday (CLDR `en-ZA`).
- **Money format:** money keeps today's `en-ZA` `Intl` format (`R 4 500,00`).
- **Ownership:** the `src/ui` foundation is built in `E01`.
- **Email and PDF:** email and PDF templates reuse the tokens but sit outside the React library.
- **Flow content:** protagonist names, prices and counts in the flows are illustrative.
