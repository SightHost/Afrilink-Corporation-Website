---
type: epic
title: "Event archive"
parent: conference-portal
covers: ["CAP-10"]
okrs: []
invariants: ["INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
companions:
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
after: []
refined: true
risk: medium
---

# Event archive

## Description

Archive entries for past events (summary, photos, highlights), published by the event team from the console and shown in the past-events section of the main website. Builds on today's past-event gallery (`event_media`, the `/events` past cards and gallery modal). Source: PRD Epic Map `E08`, `UJ-6`; architecture AD-23, AD-28, Contract index (public events API, archive fields).

## Outcome

Website visitors see each past Afrilink event's summary, photos and highlights.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | No OKR moved directly | — | — | — | — | — | — |

## Invariants

- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Requirements

- **E08-REQ-01 — Archive tab:** WHEN an event team user opens an event's archive tab, the console shall show its archive entry with its draft or published state.
- **E08-REQ-02 — Save draft:** WHEN an event team user saves an archive entry, the database shall store its summary, highlights and photo order as a draft.
- **E08-REQ-03 — Photo size:** WHEN an event team user uploads an archive photo, the portal shall store it compressed to 300 KB or less.
- **E08-REQ-04 — Not an image:** IF an uploaded file is not a JPEG, PNG or WebP image, THEN the console shall refuse it with the reason.
- **E08-REQ-05 — Photo description:** The console shall require a text description for each archive photo.
- **E08-REQ-06 — Publish:** WHEN an event team user confirms "Publish archive", the database shall set the archive entry published.
- **E08-REQ-07 — Event not over:** IF the event has not ended, THEN the console shall refuse to publish its archive entry.
- **E08-REQ-08 — Audited changes:** Every archive change shall go through a database function that writes an audit row.
- **E08-REQ-09 — Past-events link:** WHEN a visitor opens the past-events section, the website shall link each published archive entry to its archive page.
- **E08-REQ-10 — Archive page:** WHEN a visitor opens `/events/past/{slug}`, the website shall show the entry's summary, highlights and photos.
- **E08-REQ-11 — Drafts hidden:** IF an archive entry is a draft, THEN the website and `/api/events` shall not show its content.
- **E08-REQ-12 — Gallery dialog:** WHEN a visitor opens an archive photo, the website shall show it in a gallery dialog with its description.
- **E08-REQ-13 — Unknown archive page:** IF `/events/past/{slug}` names no published archive entry, THEN the website shall show a not-found message linking to past events.
- **E08-REQ-14 — Events API kept:** The `/api/events` response shall keep every existing field and add the published archive fields.
- **E08-REQ-15 — Cached photos:** The Worker shall serve archive photos with a `Cache-Control` header that lets Cloudflare cache them for one year.
- **E08-REQ-16 — Existing gallery kept:** The E08 migration shall keep every existing past-event photo and `?gallery=` link working.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | The event team publishes a past event's archive entry from the console and visitors see it on the main website | E08-REQ-01..16 | INV-7, INV-11, INV-13, INV-14, INV-15 | — |

## Done when

- After an event, the event team publishes its archive entry from the console and visitors see it at `/events/past/{slug}` and in the past-events section.
- A draft archive entry is not visible on the website or in `/api/events`.
- Archive photos are 300 KB or less and served with long cache headers (AD-28).
- Existing past-event photos and `?gallery=` links from the home-page reel still work.

## Boundaries

- Non-goal: video hosting.
- Non-goal: withdrawing a published archive entry from the website (see Assumption).
- Touch point: event pages, the event switcher and cover-image compression in the console; owner: epic-organiser-console (4.1).
- Touch point: event and ticket type writes are owned by epic-organiser-console; E08 adds archive fields and their functions only.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E08), Journeys (UJ-6), Shared nouns and seams (Event archive entry)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-23, AD-28), sections Contract index (Public events API, archive fields), Capability map
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md

## Notes

- Decision (2026-12-14): No `prd-epic` is needed; the PRD (E08, UJ-6), AD-23, AD-28 and UX Flow 7 settle the archive at its stakes (it can wait one cycle, PRD Scope).
- Decision (2026-12-14): One story: console authoring and the public archive page are one journey a person verifies end to end in one sitting; it waits on E06 story 1 (4.1) for the event pages and image compression.
- Assumption: Highlights are an ordered list of short text lines.
- Assumption: Edits to a published archive entry show on the website when saved, through the same audited function; withdrawing a published entry is out of E08. Owner to confirm: event team.
- Assumption: Archive photos extend today's `event_media` rows in the public `event-media` bucket (AD-28), so existing gallery photos become the entry's photos.
- Assumption: Past events with no published archive entry keep today's past-event card and gallery modal.
