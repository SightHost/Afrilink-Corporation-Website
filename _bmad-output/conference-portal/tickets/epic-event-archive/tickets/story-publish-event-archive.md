---
id: 1
type: story
title: "The event team publishes a past event's archive entry and visitors see it on the main website"
parent: epic-event-archive
covers: ["E08-REQ-01", "E08-REQ-02", "E08-REQ-03", "E08-REQ-04", "E08-REQ-05", "E08-REQ-06", "E08-REQ-07", "E08-REQ-08", "E08-REQ-09", "E08-REQ-10", "E08-REQ-11", "E08-REQ-12", "E08-REQ-13", "E08-REQ-14", "E08-REQ-15", "E08-REQ-16"]
okrs: []
invariants: ["INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: ["4.1"]
refined: true
hitl: false
risk: low
---

# The event team publishes a past event's archive entry and visitors see it on the main website

## Description

The whole of `UJ-6` (UX Flow 7, archive half): on the archive tab of `/admin/events/{id}`, an event team user writes a past event's summary and highlights, uploads and orders photos with descriptions, and publishes the entry. Visitors then reach `/events/past/{slug}` from the past-events section and browse the photos in a gallery dialog, while today's gallery and its links keep working.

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

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data: only event team writes archive rows; the public reads published entries only), `INV-11` (audit), `INV-13` (components: `FileDrop`, `Modal`, `Card`), `INV-14` (accessibility: photo descriptions are the image alt text; the gallery dialog traps and returns focus), `INV-15` (SAST: event dates on the archive page)
- Must not change: the existing `/api/events` fields and their `upcoming` / `past` split (AD-23); event and `event_media` `bigint` ids; cover-image compression from E06 story 1 (4.1).
- Layout: the archive tab sits inside `AdminShell` with the navy left sidebar (EXPERIENCE.md Navigation chrome); the public archive page uses `SiteShell` in the marketing register (DESIGN.md Brand & Style).
- Out of this story: video hosting; withdrawing a published entry.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-01, E08-REQ-02 | Save summary, three highlights and photo order on a past event | Stored as draft; tab shows "Draft" `StatusPill` | pgTAP + UI test |
| E08-REQ-03 | Upload a 4 MB JPEG | Stored photo ≤ 300 KB | Vitest |
| E08-REQ-04 | Upload a PDF | Refused: "Choose a JPEG, PNG or WebP image." | UI test |
| E08-REQ-05 | Save a photo with no description | Field error; not saved | UI test |
| E08-REQ-06, E08-REQ-07 | Publish a past event's entry; publish an upcoming event's entry | First published; second refused with the reason | pgTAP + UI test |
| E08-REQ-08 | Each save, upload and publish | One audit row each; no `source = 'sql'` rows | pgTAP |
| E08-REQ-09, E08-REQ-10 | Visitor opens `/events`, then the archive link | `/events/past/{slug}` shows summary, highlights, photos | UI test + staging run |
| E08-REQ-11 | Draft entry | Not in `/api/events`; `/events/past/{slug}` shows not found | Vitest + UI test |
| E08-REQ-12 | Open a photo | Gallery dialog with the description; `Esc` closes and focus returns | UI test + axe |
| E08-REQ-13 | `/events/past/no-such-event` | Not-found message with a link to past events | UI test |
| E08-REQ-14 | `GET /api/events` before and after the change | Every earlier field present; archive fields added for published entries | Vitest (contract snapshot) |
| E08-REQ-15 | `GET` an archive photo through the Worker | `Cache-Control: public, max-age=31536000, immutable` | Vitest |
| E08-REQ-16 | Existing event with gallery photos; home-reel `?gallery=<slug>` link | Photos still shown; link opens the gallery | UI test + staging run |
| INV-7 | Delegate or anonymous caller calls an archive function | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, an event team user publishes an archive entry with three photos for a past event; `/events/past/{slug}` shows its summary, highlights and gallery, each photo is 300 KB or less with a one-year cache header, and an older `?gallery=` link still opens.

## References

- parent — _bmad-output/conference-portal/tickets/epic-event-archive/epic-event-archive.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/events/past/{slug}`, `/admin/events/{id}` archive tab, Navigation chrome: AdminShell sidebar)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-library (FileDrop, Modal, EventCard)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#accessibility-floor
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-20, AD-23, AD-28), section Contract index (Public events API, archive fields)

## Notes

- Assumption: Highlights are an ordered list of short text lines (see the epic's Notes).
- Assumption: Edits to a published entry show on save through the same audited function; withdrawal is out of E08.
- Assumption: Archive photos extend today's `event_media` rows in the public `event-media` bucket (AD-28).
