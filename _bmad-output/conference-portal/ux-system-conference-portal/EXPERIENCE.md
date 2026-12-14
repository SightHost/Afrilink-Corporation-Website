---
name: Afrilink Conference Portal
status: final
updated: 2026-12-08
sources:
  - ../prd-conference-portal/prd-conference-portal.md
  - ../research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md
  - DESIGN.md
---

# Afrilink Conference Portal — Experience Spine

Shared experience contract for every epic in the conference-portal initiative (`E01`–`E08`). Visual tokens live in [DESIGN.md](DESIGN.md). Each `ux-epic` cites the sections below by anchor (for example `EXPERIENCE.md#date-and-time-components`) and adds only its own screens. This spine wins on conflict with any mock or import.

## Foundation

- **Form factor:** responsive web, one React codebase prerendered by Astro (`src/pages/[...route].astro` → `src/App.jsx`). No native app (PRD Scope, "Later").
- **Five surfaces, one library:** public site, delegate portal, company booker, organiser console (`/admin`), check-in app (`/checkin`). Universal components (`INV-13`) is met by one library at `src/ui/` that every surface imports. See [Component library](#component-library).
- **Design-system posture:** component-library delta. The library sits on one accessible headless base, React Aria Components, and is styled with the existing Tailwind brand tokens. See [Headless base decision](#headless-base-decision).
- **Accessibility standard:** WCAG 2.2 AA on every surface. The user asked for accessibility rules per component, and the portal takes payments and personal data from the public. See [Accessibility floor](#accessibility-floor).
- **Locale:** `en-ZA`, currency ZAR, time zone `Africa/Johannesburg` (SAST, UTC+2, no daylight saving). The existing helpers in `src/lib/eventsApi.js` already use these and move into `src/ui/lib/format.js`.

## Information architecture

Route names are the system proposal; each `ux-epic` may rename a leaf route but keeps the shell and the top-level prefix.

| Surface | Shell | Top-level routes | Who | Epics |
|---|---|---|---|---|
| Public site | `SiteShell` (existing Navbar and Footer) | `/events`, `/events/{slug}`, `/events/{slug}/checkout`, `/events/success`, `/events/cancelled`, `/events/ticket/?id=` (legacy link, kept) , `/events/past/{slug}` | Visitor, delegate | E02, E08 |
| Sign-in | `SiteShell`, centred form | `/account/sign-in` | All roles | E01 |
| Delegate portal | `PortalShell` | `/account` (My Tickets), `/account/tickets/{id}`, `/account/orders/{id}` (invoices, refund request), `/account/profile` (details, consent) | Delegate | E01, E04, E07 |
| Company booker | `PortalShell`, extra nav group "Company" | `/account/company`, `/account/company/bookings`, `/account/company/bookings/new`, `/account/company/bookings/{id}` (pro-forma, payment, delegates) | Company booker | E03, E04 |
| Organiser console | `AdminShell` behind Cloudflare Access | `/admin` (overview), `/admin/events`, `/admin/events/{id}` (tabs: details, ticket types, promo codes, check-in staff, archive), `/admin/orders`, `/admin/bookings`, `/admin/payments` (EFT matching), `/admin/invoices`, `/admin/refunds`, `/admin/delegates`, `/admin/invitations`, `/admin/users`, `/admin/audit` | Event team, finance, admin | E03, E04, E06, E07, E08 |
| Check-in app | `CheckinShell`, signed in with an event-scoped check-in role (not behind Cloudflare Access, AD-7) | `/checkin` (choose assigned event), `/checkin/{eventId}` (scan), `/checkin/{eventId}/search` (manual lookup), `/checkin/{eventId}/stats` | Check-in staff | E05 |

**Navigation chrome:**
- **Design language and sidebar (decided 2026-12-14 by Afrilink).** Every signed-in app (`PortalShell`, `AdminShell`) uses a left sidebar for navigation and reads as part of afrilinkcorp.co.za, not a generic dashboard: the main website's Plus Jakarta Sans type scale, navy, orange, gold and cream palette, `logo-dark-bg.svg` on the navy sidebar, pill buttons, rounded cards and the same section-heading style as the corporate pages. Content sits on the website's light page background. Shells reuse `src/ui` and the site's tokens only; no new colours, fonts or icon sets (lucide stays).
- `PortalShell`: navy sidebar, `{spacing.admin-sidebar}` wide, with the Afrilink logo at the top, then "My tickets", "Orders", "Profile", plus a "Company" group for bookers (Company, Bookings), then the account menu at the bottom. Gold left bar on the active item, as in the admin sidebar. Below `lg` the sidebar becomes a `Drawer` opened from a slim navy top bar that holds the logo and a menu button. A "Back to afrilinkcorp.co.za" link sits at the foot of the sidebar.
- `AdminShell`: same sidebar as `PortalShell` (navy, logo, gold active bar, website design language), grouped "Event" (Overview, Events, Orders, Company bookings), "Money" (Payments, Invoices, Refunds), "People" (Delegates, Invitations, Users), "System" (Audit log). Each item shows only when the user's role permits it (`INV-7`). Below `lg` the sidebar becomes a `Drawer`. An event switcher sits at the top of the sidebar.
- `CheckinShell`: full-bleed, dark (`{colors.surface-scan}`), one header row with event name, live admitted count, connection state and a menu. No site nav. The check-in app keeps this full-screen layout rather than a sidebar, because staff hold a phone in one hand at the door; its menu opens a `Drawer` styled like the sidebar.
- A user with several roles (for example event team and delegate) reaches `/admin` from the account menu ("Organiser console") and `/account` from the admin user menu ("My tickets").

**Layering rules:**
- Modals stack one level deep. A confirm dialog may open from a drawer, never from another modal.
- Checkout is a page with a stepper, not a modal. Today's `BookingModal` is replaced (see [Key flows](#key-flows), Flow 1).
- Record detail in `/admin` opens as a full page (deep-linkable). A side `Drawer` is used only for quick edits that fit in one form.

## Voice and tone

Microcopy for every surface. Persuasive page copy belongs to the website, not here.

| Do | Don't |
|---|---|
| "Pay R 9 000,00 with PayFast" | "Proceed to payment" |
| "Your seats are held for 30 minutes." | "Please complete your purchase in a timely manner." |
| "Thandi Mokoena's ticket is ready." | "Ticket successfully generated!" |
| "No tickets yet. Tickets you buy, or that a company books for you, appear here." | "Nothing to see here 🙂" |
| "Couldn't reach PayFast. Your card wasn't charged. Try again." | "An error occurred." |
| Admin: "3 EFT payments to match" | "You have pending items requiring attention" |
| Check-in: "Admit", "Refused — already in at 08:42", "Needs a name" | "Validation failed" |

- Plain English, sentence case, active voice, the user's own nouns (ticket, order, booking, refund, invoice). Use the PRD shared nouns verbatim.
- Money always as `en-ZA` ZAR with cents (`R 4 500,00`). Dates and times always SAST (see [Date and time components](#date-and-time-components)).
- Buttons name the result ("Request refund", "Assign delegate", "Publish event"), never "Submit" or "OK".
- Errors say what happened, what did not happen (especially money), and what to do next.

## Component library

**Requirement served:** universal components (`INV-13`): every page builds its buttons, cards, form fields, date pickers and other repeated UI from one shared library.

### Where it lives

```
src/ui/
  index.js              # public barrel: pages and features import only from "src/ui"
  INVENTORY.md          # generated list of every component; CI fails when stale
  tokens/
    tokens.css          # CSS custom properties for every DESIGN.md semantic colour
    tailwind-preset.js  # maps tokens to Tailwind names; tailwind.config.js uses it
  lib/
    cn.js               # class merge (clsx + tailwind-merge)
    format.js           # formatZAR, formatDate, formatTime, formatRange (en-ZA, SAST)
    dates.js            # ISO <-> ZonedDateTime helpers, SAST constant
  primitives/           # Button, Link, Card, FormField, TextInput, Textarea, Select,
                        # Combobox, Checkbox, RadioGroup, RadioCard, Switch,
                        # NumberField, MoneyField, Badge, StatusPill, Alert, Toast,
                        # Modal, ConfirmDialog, Drawer, Popover, Tooltip, Menu, Tabs,
                        # Spinner, Skeleton, VisuallyHidden
  dates/                # Calendar, RangeCalendar, DateField, TimeField, DatePicker,
                        # DateTimePicker, DateRangePicker, DateTimeRangePicker, DateText
  patterns/             # DataTable, Pagination, FilterBar, SearchField, Stepper,
                        # PageHeader, Breadcrumbs, DescriptionList, EmptyState,
                        # ErrorState, LoadingState, AsyncBoundary, StatCard,
                        # AuditTimeline, FileDrop
  shells/               # SiteShell, PortalShell, AdminShell, CheckinShell
  domain/               # EventCard, EventDateBadge, TicketTypeOption, OrderSummary,
                        # TicketPass, QrCode, DelegateFields, PayFastButton,
                        # EftDetailsCard, ConsentField, HoldTimer, CheckinScanner,
                        # CheckinVerdict, Money, DocumentLink
```

- Tiers import downward only: `domain` and `shells` → `patterns` → `dates` and `primitives` → `lib` and `tokens`.
- `src/components/` keeps marketing-only compositions (AfricaMap, GroupOrganogram, EventsReel). They too build on `src/ui` primitives. `CTAButton` becomes a thin deprecated alias of `Button` until its call sites move.
- New code in `src/ui/` is TypeScript (`.tsx`) so the props contracts below are checked. [ASSUMPTION: the architect accepts TypeScript for `src/ui` only; pages may stay `.jsx`.]

### Governance

- **Order of resort:** domain component → pattern → primitive → propose a new shared component in `src/ui`. No page-local button, card, input, modal, badge or date control.
- **Guard in `npm run lint`:** a script `scripts/check-ui.mjs` fails the build when any file outside `src/ui/` contains: `<button`, `<input`, `<select`, `<textarea`, `role="dialog"`, `fixed inset-0`, `btn-glass`, `btn-primary`, `form-input`, `shadow-card`, `type="date"`, `datetime-local`, `new Intl.DateTimeFormat`, `toLocaleDateString`, or a Tailwind palette colour (`red-*`, `green-*`, `emerald-*`, `amber-*`). Marketing files under `src/components/` get a dated allow-list that only shrinks.
- **Inventory:** `src/ui/INVENTORY.md` is generated from the folder and checked in CI (pattern from the Afrilink telecoms `packages/ui`).
- **Definition of done for any `E0x` story with UI:** screens use only `src/ui` exports; any new shared need lands in `src/ui` in the same story with its states and an INVENTORY entry.

### Headless base decision

**Decision:** build the library on **React Aria Components** (`react-aria-components` with `@internationalized/date`), styled with Tailwind and the DESIGN.md tokens. Use it for every interactive primitive, not only the date picker, so the library has one focus, keyboard and overlay model. [ASSUMPTION: Winston (architect) confirms bundle size on the public event pages; RAC is tree-shakable and public pages hydrate only the islands that need it.]

| Option | Dates and time zones | Range + time | Keyboard and screen reader | Verdict |
|---|---|---|---|---|
| Extend existing code | None exists: only format helpers in `src/lib/eventsApi.js` | No | Hand-built | Reject: would rebuild a calendar grid, segment input and focus management |
| Native `<input type="date">` / `datetime-local` | Browser zone only, no SAST control | No range | Varies by browser; iOS and desktop differ | Reject for setup; organisers abroad would enter wrong times |
| react-day-picker (shadcn pattern) | Calendar only; no time field; no zone model | Range yes, time no | Good grid | Partial: still needs hand-built time and segment inputs |
| Radix UI (used by the telecoms repo) | No date picker | — | Strong for dialogs and menus | Partial: would add a second headless library just for dates |
| **React Aria Components** | `ZonedDateTime` in `Africa/Johannesburg`; locale-driven `en-ZA` segments | DateRangePicker; TimeField; granularity to the minute | WCAG-tested grid, segments, live announcements | **Adopt** |

### Component inventory

Epic use: E01 accounts and My Tickets, E02 registration and checkout, E03 company booking, E04 refunds, E05 check-in, E06 organiser console, E07 delegate database, E08 archive.

| Component | Variants / sizes | Used in |
|---|---|---|
| Button | primary, secondary, outline, ghost, destructive, link, glass (marketing only); sm, md, lg; icon-only | All |
| Link | inline, standalone, external | All |
| Card | default, muted, inverse, interactive; padding sm, md, lg; slots header, media, body, footer | All |
| FormField | label, hint, error, required, optional, counter | All forms |
| TextInput / Textarea | text, email, tel, search, password; with prefix and suffix | E01–E04, E06, E07 |
| Select / Combobox | single; combobox with async search | E03, E06, E07 |
| Checkbox / RadioGroup / RadioCard / Switch | default, error; RadioCard with badge and price | E02–E04, E06, E07 |
| NumberField (quantity stepper) / MoneyField | stepper buttons; ZAR with cents | E02, E03, E06 |
| DatePicker / DateTimePicker / DateRangePicker / DateTimeRangePicker / TimeField / DateText | see [Date and time components](#date-and-time-components) | E04, E06, E07, E08 |
| Badge / StatusPill | success, warning, danger, info, neutral, brand; with dot | All |
| Alert | info, success, warning, danger; dismissible or fixed | All |
| Toast | success, info, warning, danger; with action | E01–E07 |
| Modal / ConfirmDialog / Drawer | sm, md, lg; brand header; destructive confirm with reason; side and bottom drawer | E02–E07 |
| Popover / Tooltip / Menu | — | E03, E06 |
| Tabs | line, pill (SubNavPill replacement) | E06, public site |
| DataTable / Pagination / FilterBar / SearchField | sortable, selectable, row actions, bulk bar, card-list below `md` | E03, E04, E06, E07 |
| Stepper | horizontal, compact ("Step 2 of 4") | E02, E03 |
| EmptyState / ErrorState / LoadingState (Skeleton, Spinner) / AsyncBoundary | page, panel, inline | All |
| PageHeader / Breadcrumbs / DescriptionList | — | E01, E03, E04, E06 |
| StatCard | value, delta, meter | E05, E06 |
| AuditTimeline | — | E03, E04, E06 |
| FileDrop | images, PDF | E08 |
| Shells (Site, Portal, Admin, Checkin) | — | All |
| EventCard / EventDateBadge | upcoming, coming soon, sold out, past | E02, E08 |
| TicketTypeOption | on sale, early-bird, few left, sold out, sales closed, not yet on sale | E02, E03 |
| OrderSummary | checkout, pro-forma, order detail, credit note | E02, E03, E04 |
| TicketPass / QrCode | active, checked in, void, unassigned | E01, E02, E03, E05 |
| DelegateFields | single, repeatable list | E02, E03 |
| PayFastButton / EftDetailsCard / DocumentLink | — | E02, E03, E04 |
| ConsentField | — | E02, E07 |
| HoldTimer | normal, last 5 minutes, expired | E02 |
| CheckinScanner / CheckinVerdict | admit, refuse, attention, offline | E05 |
| Money | default, large, negative (credit) | All money |

### Component contracts

Props are the shared contract; each epic composes them. All components forward `className` (layout only, never colour) and `ref`. `TS` notation is documentation for the `.tsx` source.

**Button**
```ts
variant?: 'primary'|'secondary'|'outline'|'ghost'|'destructive'|'link'|'glass'  // default 'primary'
size?: 'sm'|'md'|'lg'           // 36 / 44 / 52 px; 'sm' only in dense desktop tables
loading?: boolean               // shows spinner, keeps width, sets aria-busy, blocks presses
leadingIcon?: ReactNode; trailingIcon?: ReactNode  // trailing arrow only for forward navigation
iconOnly?: boolean              // requires aria-label (type error without it)
href?: string                   // renders a link with button styling
fullWidth?: boolean
type?: 'button'|'submit'|'reset' // default 'button'
onPress?: () => void            // RAC press events (mouse, touch, keyboard)
isDisabled?: boolean
```
- States: default, hover, pressed, focus-visible, disabled, loading.
- Rules: one primary per view region. Destructive actions confirm through `ConfirmDialog`. `glass` throws in development outside `SiteShell` marketing pages.
- A11y: native `<button>` or `<a>`; disabled buttons stay focusable only when a tooltip explains why (`aria-disabled`).

**Card**
```ts
variant?: 'default'|'muted'|'inverse'; padding?: 'sm'|'md'|'lg'
interactive?: boolean; href?: string   // whole card is one link; inner buttons are banned when href is set
as?: 'article'|'section'|'div'
```
- Slots: `Card.Media`, `Card.Header`, `Card.Body`, `Card.Footer`.
- A11y: an interactive card uses one link on the title with a stretched hit area, so screen readers hear the title, not the whole card.

**FormField and inputs**
```ts
// FormField wraps every control
label: string; hint?: string; error?: string; isRequired?: boolean; showOptional?: boolean
// TextInput
type?: 'text'|'email'|'tel'|'search'|'password'; value; onChange(value: string)
autoComplete?: string; inputMode?: string; prefix?: ReactNode; suffix?: ReactNode
// MoneyField
valueCents: number|null; onChange(cents: number|null); minCents?; maxCents?
// NumberField (quantity)
value: number; onChange(n); min: number; max: number; step?: number; label: string
// RadioCard
value: string; title: string; description?: string; price?: number; badge?: ReactNode; isDisabled?: boolean
// Combobox
items | loadItems(query): Promise<Item[]>; selectedKey; onSelectionChange; emptyText
```
- Label above the control, always visible. No placeholder-as-label.
- Required fields carry no asterisk; optional fields say "(optional)", because most portal fields are required.
- Errors appear after blur or submit, never on first keystroke; on submit, focus moves to the first invalid field and an error summary `Alert` lists each problem as a link.
- A11y: `aria-describedby` joins hint and error; `aria-invalid` on error; quantity stepper buttons are 44px.

**Badge / StatusPill**
```ts
tone: 'success'|'warning'|'danger'|'info'|'neutral'|'brand'; children: string; dot?: boolean
// StatusPill maps a domain state to tone and wording
kind: 'order'|'ticket'|'refund'|'event'|'invoice'|'payment'|'ticketType'; state: string
```
StatusPill mapping (the only place state words and tones are decided):

| Kind | State → tone |
|---|---|
| order | pending, awaiting_eft → warning; paid → success; expired, failed, cancelled → neutral; on_hold → danger; refund_requested → info; partly_refunded, refunded → neutral |
| ticket | unassigned → warning; assigned → success; checked in → info; void → neutral |
| refund | requested → info; approved → warning; declined → neutral; refunded → success |
| event | draft → neutral; published → info; live → success; past → neutral |
| invoice | issued → warning; paid → success; cancelled → neutral |
| payment | pending → warning; confirmed → success; refunded → neutral |
| ticketType | on sale → success; early-bird → brand; sold out → neutral; sales closed → neutral; not yet on sale → info |

**Alert and Toast**
```ts
// Alert
tone; title?: string; children; action?: ReactNode; onDismiss?: () => void
// Toast (imperative)
toast({ tone, title, description?, action?: { label, onPress }, duration?: number })
```
- Alerts hold page-level and form-level messages that must stay; toasts confirm a completed action only.
- Toasts last 6 s, pause on hover or focus, never carry the only copy of an error, and stack at most 3.
- A11y: toast region `aria-live="polite"`; danger alerts `role="alert"`.

**Modal, ConfirmDialog, Drawer**
```ts
// Modal
isOpen; onOpenChange(open); title: string; size?: 'sm'|'md'|'lg'; brandHeader?: boolean
isDismissable?: boolean   // false while a request is in flight
// ConfirmDialog
title; body; confirmLabel: string; tone?: 'default'|'destructive'
requireReason?: boolean   // refunds, voids, manual payments, role changes (INV-11 audit)
onConfirm(reason?: string): Promise<void>
// Drawer
side?: 'right'|'bottom'; title; isOpen; onOpenChange
```
- Focus moves into the dialog on open and returns to the trigger on close; focus is trapped; `Esc` closes unless a request is in flight; background is `inert`.
- Below `sm`, Modal renders as a bottom sheet.
- ConfirmDialog focuses the safe button ("Keep ticket") first for destructive tones.

**DataTable**
```ts
columns: { key; header; cell?(row); sortable?; align?: 'start'|'end'; width? }[]
rows; rowKey; isLoading?; error?: Error|null; onRetry?()
emptyState: ReactNode            // required: every table states its own empty copy
selectionMode?: 'none'|'multiple'; selectedKeys?; onSelectionChange?
bulkActions?: ReactNode          // shown in a sticky bar when rows are selected
rowActions?(row): MenuItem[]
sort?; onSortChange?; page?; pageSize?; total?; onPageChange?
mobileLayout?: 'cards'|'scroll'  // default 'cards' below md
```
- Pagination, never infinite scroll. Default page size 25; 50 and 100 offered.
- Money right-aligned with tabular figures. Dates in `medium` format.
- Filters and sort live in the URL query so a filtered list can be shared and the back button restores it.
- A11y: RAC `Table` grid semantics; sortable headers announce direction; row actions in a `Menu` reachable by keyboard.

**Stepper**
```ts
steps: { id; label }[]; currentId; completedIds; onStepPress?(id)  // only completed steps are pressable
variant?: 'horizontal'|'compact'   // compact below md: "Step 2 of 4 · Delegates"
```
- Checkout steps (E02): Tickets → Delegates → Your details → Review and pay. Company booking (E03): Tickets → Company and billing → Review → Pro-forma.
- A11y: `<ol>` with `aria-current="step"`; step change moves focus to the new step heading.

**State components**
```ts
EmptyState: { title; body?; action?; illustration?: 'none'|'icon' }
ErrorState: { title?; body?; onRetry?; reference?: string }   // reference = order or request id
LoadingState: { variant: 'page'|'panel'|'inline'; label: string }  // label read by screen readers
AsyncBoundary: { status: 'loading'|'error'|'empty'|'ready'; ...the three above; children }
```

**Domain components (selected contracts)**
```ts
TicketTypeOption: { ticketType; state: 'on_sale'|'early_bird'|'few_left'|'sold_out'|'sales_closed'|'not_yet'; remaining?; earlyBirdEndsAt? }
OrderSummary: { lines: { label; qty; unitCents; totalCents }[]; discountCents?; vatCents; totalCents; mode: 'checkout'|'proforma'|'order'|'credit_note' }
TicketPass: { ticket; event; holderName|null; state: 'active'|'checked_in'|'void'|'unassigned'; printable?: boolean }
QrCode: { value: `AFRILINK-TICKET:${string}`; size?: number; label: string }   // INV-9: identifier only
DelegateFields: { index; value: { firstName; lastName; email; jobTitle?; company? }; onChange; isBuyer?: boolean }
PayFastButton: { amountCents; isRedirecting; onPress }   // label "Pay R … with PayFast", lock icon
EftDetailsCard: { bank; accountName; accountNumber; branchCode; reference; amountCents; dueDate }   // copy buttons per field
ConsentField: { wordingVersion: string; checked; onChange }  // stores wording version with the answer (INV-10)
HoldTimer: { expiresAt: string }   // "Seats held for 24:13"
CheckinScanner: { onDecode(value: string); isPaused; torch?: boolean }
CheckinVerdict: { verdict: 'admit'|'refuse'|'attention'; reason?: 'already_in'|'void'|'wrong_event'|'not_found'|'needs_name'; delegateName?; ticketType?; firstCheckInAt? }
Money: { cents: number; size?: 'default'|'large' }   // "R 4 500,00"; negative shows "−R 450,00"
```

## Date and time components

For event setup, ticket sales windows, early-bird windows, refund deadlines, invitation scheduling, report ranges and archive dates.

**Components** (all in `src/ui/dates/`, all on React Aria Components):

| Component | Value | Use |
|---|---|---|
| `DateField` | `YYYY-MM-DD` | typed date, no popover (dense admin filters) |
| `DatePicker` | `YYYY-MM-DD` | archive date, refund deadline |
| `TimeField` | `HH:mm` | used inside the pickers below |
| `DateTimePicker` | ISO with offset, `2027-03-14T09:00:00+02:00` | event start and end, invitation send time |
| `DateRangePicker` | `{ start, end }` dates | reports, exports, audit log filter |
| `DateTimeRangePicker` | `{ start, end }` ISO with offset | ticket-type sales window, early-bird window |
| `DateText` | displays any of the above | every read-only date |

**Shared contract:**
```ts
value: string|null; onChange(value: string|null)
label: string; hint?: string; error?: string; isRequired?: boolean
minValue?: string; maxValue?: string      // same format as value
isDateUnavailable?(date: string): boolean
granularity?: 'day'|'minute'              // date-time pickers default 'minute'
minuteStep?: 1|5|15                       // default 15 for setup screens
presets?: { label: string; value }[]      // range pickers only, e.g. "Last 7 days"
```

**Time zone rules:**
- The pickers edit in `Africa/Johannesburg` regardless of the browser's zone. An organiser in London still enters "09:00" and means 09:00 SAST.
- Every time field shows the suffix "SAST" in its label area. Display text with a time ends in "SAST" on organiser and delegate screens: `14 Mar 2027, 09:00 SAST`.
- Values cross the API as ISO 8601 with `+02:00`; the database stores `timestamptz`. [ASSUMPTION: Winston confirms the storage type.]

**Formats (`en-ZA`, from `Intl.DateTimeFormat`):**

| Purpose | Output |
|---|---|
| Input segments | `2027/03/14` and `09:00` (24-hour) |
| Full (event pages, ticket pass) | `Sunday, 14 March 2027` |
| Medium (tables, cards) | `14 Mar 2027` |
| Date and time | `14 Mar 2027, 09:00 SAST` |
| Range | `14–16 Mar 2027` |
| Relative (only beside an absolute date) | "in 3 days", "2 hours ago" |

**Calendar behaviour:** week starts on Sunday (CLDR `en-ZA`). Today has a navy ring. Arrow keys move by day, `PageUp`/`PageDown` by month, `Shift+PageUp`/`PageDown` by year, `Home`/`End` to week start and end, `Enter` selects, `Esc` closes. Below `sm` the calendar opens in a bottom sheet. Typing into the segments works without opening the calendar.

**Validation rules the pickers enforce** (messages shown under the field):
- `IF` a range end is before its start, `THEN` the picker shows "End must be after start."
- `IF` a ticket-type sales window ends after the event starts, `THEN` the picker shows "Sales must close before the event starts (14 Mar 2027, 09:00 SAST)."
- `IF` an early-bird window falls outside its ticket type's sales window, `THEN` the picker shows "Early-bird must sit inside the sales window."
- `IF` two early-bird windows on one ticket type overlap, `THEN` the picker shows "This overlaps the early-bird from 1–31 Oct 2026."
- The pickers never swap, clamp or rewrite a typed value.

**Timeline preview (E06):** under the sales-window and early-bird pickers, the event setup screen shows a one-line `SalesTimeline` bar: early-bird segment, full-price segment, event day. It is a read-only check, drawn from the picker values.

## Component patterns

Behavioural rules that span epics. Visual specs live in [DESIGN.md](DESIGN.md#components).

| Pattern | Rule |
|---|---|
| Primary action placement | Forms: primary action bottom-left on desktop, full-width sticky bottom bar on mobile checkout. Admin record pages: primary action top-right in `PageHeader`. |
| Destructive actions | Always `ConfirmDialog`; refunds, voids, manual payment matches and role changes require a reason that is written to the audit trail (`INV-11`). |
| Optimistic updates | Banned for money, tickets and check-in. Allowed only for list filters and UI preferences. |
| Long forms | Group with `fieldset` + legend. Save drafts automatically only in admin event setup (every 10 s, "Saved 09:42"). |
| Money | Always `Money` or `MoneyField`; VAT shown on every invoice-type summary. |
| Status | Always `StatusPill`; never free-text state or colour alone. |
| Copyable values | Order references, EFT references and ticket ids have a copy button with a "Copied" toast. |
| Exports | CSV export buttons say what they export and how many rows: "Export 214 delegates (CSV)". |
| Document links | Invoices and credit notes open the stored PDF in a new tab via `DocumentLink` with file size. |

## State patterns

Every data surface renders through `AsyncBoundary` and states each of these.

| State | Treatment |
|---|---|
| Cold load | `Skeleton` that matches the final layout (rows for tables, blocks for cards). Spinners only inside buttons and for loads under 1 s. |
| Empty | `EmptyState`: what this place is for, and the one action that fills it. Admin empties name the next step ("No ticket types yet. Add the first one before publishing."). |
| No results (filtered) | "No orders match these filters." plus a "Clear filters" button. |
| Error | `ErrorState` with plain cause, a retry button, and a reference id when money or an order is involved. |
| Partial failure | Keep loaded data; show an `Alert` above the failed panel. |
| Offline (portal) | A top `Alert`: "You're offline. Your tickets below are the last saved copy." My Tickets keeps the last-loaded QR codes on the device. [ASSUMPTION: E01 caches My Tickets for offline door use.] |
| Offline (`/checkin`) | Header shows "Offline" in amber. Behaviour depends on `OQ-8`; until decided, scans show the attention verdict "Can't check — no connection" and never admit silently. |
| Permission denied | Nav hides items the role cannot use. A direct URL to a forbidden page shows "This page is for the Afrilink event team." with a link to the user's home. No data leaks in the error. |
| Signed out / session expired | Redirect to sign-in with a return URL; unsaved admin form data is kept in session storage. |
| In flight | The pressed button shows `loading`; the form is read-only; modals cannot close. |
| Payment pending | "Confirming your payment" with polling (as today's checkout result page) and a reference to quote. |
| Hold expiring | `HoldTimer` turns warning at 5 minutes and announces once; on expiry the checkout shows an Alert and returns to ticket choice with the cart kept. |

## Interaction primitives

- **Press, not click:** all controls use RAC press events so mouse, touch, pen and keyboard behave the same.
- **Keyboard:** `Tab` order follows reading order; `Esc` closes the topmost overlay; `/` focuses the table search in `/admin`; `Enter` submits single-field forms.
- **Hover** only adds; nothing is reachable by hover alone. Tooltips never hold required information.
- **Motion:** 150–250 ms ease-out for overlays and toasts; no hover lift or light sweep in the application register; `prefers-reduced-motion` removes all non-essential motion (existing rule in `src/index.css`, kept).
- **Scanning (`/checkin`):** camera opens on the scan screen; each decode pauses scanning for the verdict, then resumes on tap or after 2.5 s for an admit, and only on tap for refuse or attention. Vibration: one short pulse admit, three pulses refuse, two pulses attention.
- **Banned everywhere:** infinite scroll, modal on modal, auto-advancing carousels in the application register, placeholder-only labels, disabled submit buttons with no stated reason, `alert()`/`confirm()` browser dialogs.

## Accessibility floor

WCAG 2.2 AA on every surface; library components carry it so pages inherit it.

- **Contrast:** text 4.5:1, large text and UI outlines 3:1, measured per pair in [DESIGN.md](DESIGN.md#colors). White on orange and gold on white are banned.
- **Focus:** visible 2px navy ring with offset on light surfaces, gold on navy; never removed. Focus is not hidden behind sticky headers (2.4.11).
- **Targets:** 44×44px minimum for touch; 64px in `/checkin` (2.5.8 exceeded on purpose).
- **Names and roles:** every control has a visible label used as its accessible name; icon-only buttons need `aria-label` (enforced by type).
- **Forms:** errors in text next to the field and in a summary on submit; `autocomplete` tokens on personal fields (name, email, tel, organization, street-address) so the browser can pre-fill returning delegates' details (supports `UJ-5`).
- **Announcements:** toast region polite; hold timer announces at 5 minutes and expiry only; check-in verdict announced assertively with name and reason.
- **Dragging:** none required (2.5.7); FileDrop always has a "Choose files" button.
- **Authentication:** sign-in never asks the user to transcribe or solve a puzzle (3.3.8); Turnstile runs invisible.
- **Reflow:** every surface works at 320px width and 200% zoom without horizontal scroll, except DataTable, which switches to cards.
- **Language:** `<html lang="en-ZA">`.
- **QR and print:** the ticket pass prints in black on white with the QR at least 35 mm wide; the ticket id prints under the QR for manual lookup.

## Responsive & platform

| Breakpoint | Public and portal | `/admin` | `/checkin` |
|---|---|---|---|
| `< sm` (phones) | Single column; bottom sheets; sticky checkout bar; bottom tab bar in portal | Read-only use supported; tables as cards | Primary target: portrait, full-screen camera |
| `sm`–`md` | Single column, wider forms | Drawer nav; tables as cards | Tablet portrait at a desk |
| `≥ lg` | Two-column checkout (form + sticky `OrderSummary`) | Sidebar + content up to 1280px | Same as phone, centred |

- `/checkin` targets Chrome on Android first. On iOS Safari, `BarcodeDetector` is off by default, so `CheckinScanner` loads the zxing-wasm polyfill served from our own site; html5-qrcode is not used (research, "Email, QR scanning, PDFs and CSV"). Camera needs HTTPS.
- Email templates (Resend) are outside this React library but reuse the tokens: navy header with `logo-dark-bg@2x.png`, orange button with navy label, 600px width, system font fallback.
- PDF invoices and tickets are generated server-side (pdf-lib) and reuse the colour and type tokens; Plus Jakarta Sans embedding is unverified in pdf-lib, so Arial or Helvetica is the fallback.

## Existing UI audit

Where current pages duplicate button, card and other styles instead of using shared components (repo at commit `d331003`). Each row becomes a migration task once `src/ui` exists.

| # | Duplication | Where | Move to |
|---|---|---|---|
| A-1 | Hand-rolled card shells (`bg-afrilink-surface` + `rounded-xl` or `rounded-2xl` + `border-afrilink-grey-light` + `shadow-card`), about 35 copies, radius mixed 12px and 16px | `EventsPage.jsx:28,63`; `TicketPage.jsx:33,43`; `EventCheckoutResultPage.jsx:41`; `GroupOrganogram.jsx:139`; `AboutCeoPage.jsx:58,94,122`; `AboutOverviewPage.jsx:85,156`; `AboutShareholdersPage.jsx:64,81,141,174`; `GovernanceBbeePage.jsx:64,143`; `GovernanceCompliancePage.jsx:90`; `GovernanceLabourPage.jsx:63,107,133`; `GovernanceOverviewPage.jsx:67,89,108,127`; `InvestmentsPage.jsx:141`; `SectorDigitalPage.jsx:66`; `SectorHumanCapitalPage.jsx:74`; `SectorInfrastructurePage.jsx:74`; `SectorMiningPage.jsx:58,70,82`; `SectorStrategicPage.jsx:81`; `AboutGalleryPage.jsx:86` | `Card` |
| A-2 | Raw `btn-glass` buttons that bypass `CTAButton` | `AfricaMap.jsx:353`; `CookieBanner.jsx:35`; `DocPreviewModal.jsx:161,167`; `GovernanceDocCard.jsx:100`; `GroupOrganogram.jsx:130`; `InvestmentTemplate.jsx:77,105`; `LegalModal.jsx:122` | `Button` |
| A-3 | Other hand-rolled pill and rectangle buttons | `GovernanceDocCard.jsx:93`; `GroupOrganogram.jsx:122`; `InvestmentTemplate.jsx:282` (navy pill); `GovernanceBbeePage.jsx:88`, `GovernanceLabourPage.jsx:84` (`rounded-lg` orange rectangles, white on orange) | `Button` |
| A-4 | Selected-pill filters (white text on orange), six copies | `SubNavPill.jsx:23`; `AboutPage.jsx:16`; `AboutGalleryPage.jsx:71`; `GovernancePage.jsx:92`; `InvestmentsPage.jsx:189`; `AfricaMap.jsx:99`; `Navbar.jsx:232` | `Tabs` (pill) |
| A-5 | Two input styles: `.form-input` (50px, gold focus) vs BookingModal `inputClass` (about 44px, orange focus, 15px text) | `ContactPage.jsx:149–213`; `BookingModal.jsx:53` | `TextInput`, `Select`, `Textarea` in `FormField` |
| A-6 | Six hand-rolled modal overlays, overlay opacity 60/70/80/95%, only two set `role="dialog"`, no focus trap or focus return found | `BookingModal.jsx:58`; `DocPreviewModal.jsx:8`; `EventGalleryModal.jsx:34`; `LegalModal.jsx:75`; `QuickSearchModal.jsx:76`; `AboutGalleryPage.jsx:131` | `Modal` |
| A-7 | Hand-rolled status pills with Tailwind palette colours or white on orange | `TicketPage.jsx` "Checked in" (`green-50`); `GovernanceDocCard.jsx:28` (`emerald-500`); `EventsPage.jsx:34,70` "Coming soon", "Featured"; `InvestmentTemplate.jsx:64,68`; `AboutOverviewPage.jsx:104,195` | `Badge` / `StatusPill` |
| A-8 | Hand-rolled error alert in Tailwind reds | `BookingModal.jsx:198` | `Alert` |
| A-9 | Four different loading treatments with `Loader2` | `BookingModal.jsx`; `EventsPage.jsx`; `TicketPage.jsx`; `EventCheckoutResultPage.jsx` | `LoadingState`, `Button loading` |
| A-10 | Quantity stepper with 36px targets | `BookingModal.jsx` (Fewer / More tickets) | `NumberField` |
| A-11 | Dead CSS: `.btn-primary` is defined but used nowhere | `src/index.css` | Delete in migration |
| A-12 | Contrast failures: `CTAButton` orange variant (white on orange 2.92:1); 174 uses of `text-afrilink-orange` for text on white (2.92:1); `.form-input` border `#D1D1D1` (1.53:1); gold focus ring on white (1.43:1); orange footer with white text | `CTAButton.jsx`; across `src/`; `src/index.css`; `Footer.jsx:42` | Tokens in DESIGN.md |
| A-13 | Date formatting lives in a feature file, not the library | `src/lib/eventsApi.js:66–86` | `src/ui/lib/format.js`, `DateText` |

What is already good and moves into the library as-is: `CTAButton`'s variant and size API (becomes `Button`), `EventDateBadge`, the `en-ZA`/SAST formatters, the brand modal header and ticket pass layout, the checkout-result polling states, and the reduced-motion rules.

## Key flows

Protagonists, prices and counts are illustrative, not real users or real prices.

### Flow 1 — Thandi buys two named tickets (`UJ-1`, E02)

Thandi Mokoena, a project manager in Johannesburg, books herself and a colleague on her phone.

1. On `/events`, an `EventCard` shows the annual event with `EventDateBadge`, "Tickets from R 3 500,00" and an early-bird `StatusPill`.
2. She opens `/events/{slug}` and presses "Book tickets" (`Button` primary). The checkout page opens with a `Stepper` (compact: "Step 1 of 4 · Tickets").
3. She picks "Early-bird delegate" (`TicketTypeOption`, "Early-bird ends 31 Jan 2027, 23:59 SAST") and sets quantity 2 (`NumberField`). `HoldTimer` starts: "Seats held for 30:00".
4. Step 2: two `DelegateFields` blocks. "This is me" fills block 1 from her details.
5. Step 3: her billing details, a promo code field, `ConsentField` for future events.
6. Step 4: `OrderSummary` with discount and VAT; `PayFastButton` "Pay R 6 300,00 with PayFast".
7. **Climax:** back from PayFast, the result page turns to "You're booked" with two `TicketPass` links, one per named delegate, and a `DocumentLink` to the tax invoice.

Failure: PayFast cancelled → "Payment not completed. You weren't charged." with "Back to your tickets choice" (cart kept while the hold lasts). Hold expires mid-form → `Alert` and return to step 1. Sold out between steps → `TicketTypeOption` shows sold out and the stepper returns to step 1 with an `Alert`.

### Flow 2 — Pieter books 20 seats for his company and names them later (`UJ-2`, E03)

Pieter van Wyk, an office manager at a mining firm, books by EFT.

1. Signed in, he opens Company → "New booking". `Stepper`: Tickets → Company and billing → Review → Pro-forma.
2. He adds 15 delegate and 5 VIP tickets (`TicketTypeOption` with `NumberField`), confirms billing name and VAT number (`TextInput`), and reviews the `OrderSummary` in pro-forma mode.
3. The pro-forma screen shows `EftDetailsCard` with a mono reference and copy buttons, and a `DocumentLink` to the pro-forma PDF. Booking status `StatusPill`: "Awaiting EFT".
4. Finance matches the EFT (Flow 5). Pieter gets an email; the booking shows "Paid" and a `DataTable` of 20 unassigned tickets.
5. He selects rows and assigns names (`Drawer` with `DelegateFields`), or uploads names later.
6. **Climax:** each row turns "Assigned" and each delegate gets their own ticket email.

Failure: replacing a delegate → `ConfirmDialog` "Replace Sam Ndlovu? Sam's ticket stops working and the new delegate gets a new QR ticket." Pro-forma lapses → "Cancelled" pill and "Request a new pro-forma" action.

### Flow 3 — Thandi asks for a refund (`UJ-3`, E04)

1. In `/account/orders/{id}`, she presses "Request refund" (`Button` outline).
2. A `Modal` shows the refund policy summary (`OQ-3`), the tickets to refund (`Checkbox` list) and a reason (`Textarea`).
3. **Climax:** the order shows `StatusPill` "Refund requested" and a dated `AuditTimeline` entry; a toast confirms.
4. After approval and payout the ticket's pass shows "Void", and a credit-note `DocumentLink` appears.

Failure: past the refund deadline → the action is replaced by an `Alert` with the policy and a contact link.

### Flow 4 — Naledi sets up and runs the annual event (`UJ-4`, E06)

Naledi Dube, on the Afrilink event team, works on a laptop.

1. `/admin/events` → "New event". `DateTimePicker` for start and end (SAST), venue fields, cover image (`FileDrop`).
2. Ticket types tab: per type, `MoneyField` price, capacity `NumberField`, `DateTimeRangePicker` sales window, and an optional early-bird `DateTimeRangePicker` with its price. The `SalesTimeline` preview shows early-bird, full price and event day.
3. Promo codes tab: `DataTable` plus a `Drawer` form with a validity `DateRangePicker`.
4. She presses "Publish event"; a `ConfirmDialog` lists what goes live.
5. **Climax:** the overview shows `StatCard`s for tickets sold, revenue and company bookings, and the event appears on `/events`.
6. On the day the same overview shows live attendance from check-in.

Failure: an early-bird window outside the sales window → picker error, and "Publish" lists the blocking problem.

### Flow 5 — Ayesha matches an EFT payment (`UJ-2` step 3, E03/E06)

Ayesha Patel, Afrilink finance, opens `/admin/payments`: a `DataTable` of bookings awaiting EFT with reference, company and amount. She searches the bank reference, opens the booking, presses "Mark as paid", enters the bank date (`DatePicker`) and amount, and confirms with a reason (`ConfirmDialog requireReason`). **Climax:** the booking turns "Paid", the tax invoice is issued, and the audit log records her. Failure: amount differs from the pro-forma → `Alert` warning and the confirm button reads "Record part payment".

### Flow 6 — Sipho admits delegates at the door (`UJ-1` step 5, E05)

Sipho Khumalo, check-in staff, uses his own Android phone.

1. He opens `/checkin`, signs in through Cloudflare Access, and picks his assigned event.
2. The camera fills the screen (`CheckinScanner`); the header shows the event name and "312 in".
3. He scans Thandi's QR. **Climax:** green `CheckinVerdict` "Admit — Thandi Mokoena, Early-bird delegate", one vibration, and the count goes to 313. It resumes in 2.5 s.
4. A second scan of the same ticket → red "Refused — already in at 08:42" (`INV-5`).
5. A company ticket with no name → amber "Needs a name"; Sipho types the name in a 64px-target form and admits (`INV-4`).
6. A void ticket → red "Refused — ticket cancelled" (`INV-6`).

Failure: QR won't scan → "Search" tab: `SearchField` by name, email or the printed ticket id. No connection → amber "Can't check — no connection" until `OQ-8` is decided.

### Flow 7 — Returning delegate and archive (`UJ-5`, `UJ-6`, E07/E08)

A consenting past delegate opens the invitation email, signs in, and finds checkout step 3 pre-filled (`autocomplete` plus stored details). A visitor browses `/events/past/{slug}`: archive entry with summary, highlights and a gallery `Modal`.

## Inspiration & anti-patterns

- **Kept from the current site:** pill buttons, navy brand header in the booking modal, the ticket pass with perforation, the checkout-result states, `en-ZA` formatting.
- **Lifted from the Afrilink telecoms `packages/ui`:** a generated component inventory checked in CI, one `StatusBadge` mapping with measured contrast, navy as the label on brand orange, and a date range that never rewrites what the user typed.
- **Lifted from Quicket and Eventbrite checkouts:** a visible seat-hold timer and per-ticket attendee names.
- **Rejected — glass buttons in apps:** the light sweep and blur cost legibility and speed on admin tables and at a dark venue door.
- **Rejected — checkout in a modal:** two named delegates, consent and a promo code do not fit one modal on a phone, and a modal cannot be deep-linked or restored after PayFast.
- **Rejected — native date inputs for setup:** they follow the browser's time zone and render differently on each platform.
