---
name: Afrilink Conference Portal
description: Visual tokens for every conference-portal surface (public site, delegate portal, company booker, /admin console, /checkin app). Extends the current Afrilink brand in tailwind.config.js and src/index.css; adds only text-safe and status shades.
status: final
updated: 2026-12-08
sources:
  - ../../../tailwind.config.js
  - ../../../src/index.css
  - ../../../public/brand/
colors:
  # --- Raw brand (unchanged values from tailwind.config.js `afrilink.*`) ---
  orange: '#F37121'
  orange-hover: '#F27304'
  orange-soft: '#F29257'
  navy: '#040922'
  fg-80: '#2B3044'
  fg-60: '#5A5E6E'
  gold: '#FFD177'
  butter: '#FFE9B3'
  cream: '#F9EFE0'
  grey: '#D1D1D1'
  grey-light: '#EDEDED'
  ink: '#161616'
  white: '#FFFFFF'
  # --- Added raw shades (new; each one closes a measured contrast gap) ---
  orange-strong: '#A84A0E'   # orange for text and links: 5.75:1 on white, 5.05:1 on cream
  orange-tint: '#FDE8D9'     # selected-row and highlight tint; navy on it 16.60:1
  grey-strong: '#8A8D99'     # input outline: 3.31:1 on white (WCAG 1.4.11)
  neutral-tint: '#F4F4F5'    # disabled and neutral badge background
  green-dark: '#166534'
  green-tint: '#DCFCE7'
  amber-dark: '#92400E'
  amber-tint: '#FEF3C7'
  amber-fill: '#FBBF24'
  red-dark: '#991B1B'
  red-tint: '#FEE2E2'
  blue-dark: '#1E40AF'
  blue-tint: '#DBEAFE'
  # --- Semantic roles (components reference these, never raw keys) ---
  surface: '#FFFFFF'
  surface-muted: '#F9EFE0'
  surface-highlight: '#FFE9B3'
  surface-inverse: '#040922'
  surface-scan: '#161616'
  text: '#040922'
  text-secondary: '#2B3044'
  text-muted: '#5A5E6E'
  text-on-inverse: '#FFFFFF'
  text-accent-on-inverse: '#FFD177'
  text-link: '#A84A0E'
  action-primary: '#F37121'
  action-primary-hover: '#F27304'
  on-action-primary: '#040922'
  action-secondary: '#040922'
  on-action-secondary: '#FFFFFF'
  action-danger: '#991B1B'
  on-action-danger: '#FFFFFF'
  border: '#D1D1D1'
  border-subtle: '#EDEDED'
  border-input: '#8A8D99'
  border-selected: '#F37121'
  focus-ring: '#040922'
  focus-ring-inverse: '#FFD177'
  focus-halo: '#FFD177'
  overlay: '#040922'
  disabled-bg: '#F4F4F5'
  disabled-fg: '#5A5E6E'
  status-success-fg: '#166534'
  status-success-bg: '#DCFCE7'
  status-warning-fg: '#92400E'
  status-warning-bg: '#FEF3C7'
  status-danger-fg: '#991B1B'
  status-danger-bg: '#FEE2E2'
  status-info-fg: '#1E40AF'
  status-info-bg: '#DBEAFE'
  status-neutral-fg: '#5A5E6E'
  status-neutral-bg: '#F4F4F5'
  status-brand-fg: '#040922'
  status-brand-bg: '#FDE8D9'
  checkin-admit: '#166534'
  checkin-refuse: '#991B1B'
  checkin-attention: '#FBBF24'
typography:
  # Marketing ramp: unchanged from tailwind.config.js fontSize (public site only)
  display-h1:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 70px
    fontWeight: '600'
    lineHeight: '1.1'
  display-h2:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 42px
    fontWeight: '600'
    lineHeight: '1.2'
  display-h3:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 37px
    fontWeight: '600'
    lineHeight: '1.2'
  display-h4:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 28px
    fontWeight: '600'
    lineHeight: '1.4'
  lead:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 21px
    fontWeight: '500'
    lineHeight: '1.6'
  body:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 17px
    fontWeight: '500'
    lineHeight: '1.7'
  # Application ramp (portal, booker, /admin, /checkin, checkout): new, denser
  title-lg:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 28px
    fontWeight: '600'
    lineHeight: '1.25'
  title:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 22px
    fontWeight: '600'
    lineHeight: '1.3'
  title-sm:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body-app:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 16px
    fontWeight: '500'
    lineHeight: '1.6'
  body-sm:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 14px
    fontWeight: '500'
    lineHeight: '1.5'
  label:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 13px
    fontWeight: '600'
    lineHeight: '1.5'
  caption:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.4'
  numeric:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 16px
    fontWeight: '700'
    lineHeight: '1.4'
  mono:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.5'
  checkin-verdict:
    fontFamily: 'Plus Jakarta Sans'
    fontSize: 40px
    fontWeight: '700'
    lineHeight: '1.1'
rounded:
  sm: 4px
  form: 6px
  md: 8px
  card: 12px
  modal: 16px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  '10': 40px
  '12': 48px
  '16': 64px
  control-sm: 36px
  control-md: 44px
  control-lg: 52px
  touch-min: 44px
  checkin-target: 64px
  gutter-mobile: 16px
  gutter: 24px
  form-max: 640px
  content-max: 1280px
  admin-sidebar: 256px
components:
  button-primary:
    background: '{colors.action-primary}'
    backgroundHover: '{colors.action-primary-hover}'
    foreground: '{colors.on-action-primary}'
    radius: '{rounded.full}'
    typography: '{typography.label}'
    height: '{spacing.control-md}'
  button-secondary:
    background: '{colors.action-secondary}'
    foreground: '{colors.on-action-secondary}'
    radius: '{rounded.full}'
    height: '{spacing.control-md}'
  button-outline:
    background: '{colors.surface}'
    foreground: '{colors.text}'
    border: '{colors.border-input}'
    radius: '{rounded.full}'
    height: '{spacing.control-md}'
  button-ghost:
    background: 'transparent'
    foreground: '{colors.text}'
    radius: '{rounded.full}'
  button-destructive:
    background: '{colors.action-danger}'
    foreground: '{colors.on-action-danger}'
    radius: '{rounded.full}'
  button-link:
    foreground: '{colors.text-link}'
  button-glass:
    note: 'Marketing hero over photography only. Keeps the .btn-glass look; label is {colors.text-on-inverse} on a navy-tinted glass, or {colors.on-action-primary} on the orange glass.'
  button-disabled:
    background: '{colors.disabled-bg}'
    foreground: '{colors.disabled-fg}'
  focus-ring:
    color: '{colors.focus-ring}'
    colorOnInverse: '{colors.focus-ring-inverse}'
    halo: '{colors.focus-halo}'
    width: 2px
    offset: 2px
  input:
    background: '{colors.surface}'
    foreground: '{colors.text}'
    border: '{colors.border-input}'
    borderInvalid: '{colors.status-danger-fg}'
    radius: '{rounded.form}'
    height: '{spacing.control-md}'
    typography: '{typography.body-app}'
  field-label:
    foreground: '{colors.text-secondary}'
    typography: '{typography.label}'
  field-hint:
    foreground: '{colors.text-muted}'
    typography: '{typography.body-sm}'
  field-error:
    foreground: '{colors.status-danger-fg}'
    typography: '{typography.body-sm}'
  radio-card:
    border: '{colors.border}'
    borderSelected: '{colors.border-selected}'
    backgroundSelected: '{colors.orange-tint}'
    radius: '{rounded.card}'
  card:
    background: '{colors.surface}'
    border: '{colors.border-subtle}'
    radius: '{rounded.card}'
    shadow: '0 2px 18px rgba(4, 9, 34, 0.06)'
    shadowHover: '0 10px 34px rgba(4, 9, 34, 0.12)'
  card-muted:
    background: '{colors.surface-muted}'
    border: '{colors.border-subtle}'
    radius: '{rounded.card}'
  card-inverse:
    background: '{colors.surface-inverse}'
    foreground: '{colors.text-on-inverse}'
    radius: '{rounded.card}'
  modal:
    background: '{colors.surface}'
    overlay: '{colors.overlay}'
    overlayOpacity: '0.7'
    radius: '{rounded.modal}'
    shadow: '0 10px 34px rgba(4, 9, 34, 0.12)'
  modal-header-brand:
    background: '{colors.surface-inverse}'
    foreground: '{colors.text-on-inverse}'
    eyebrow: '{colors.text-accent-on-inverse}'
  popover:
    background: '{colors.surface}'
    border: '{colors.border-subtle}'
    radius: '{rounded.md}'
  badge-success:
    background: '{colors.status-success-bg}'
    foreground: '{colors.status-success-fg}'
    radius: '{rounded.full}'
    typography: '{typography.caption}'
  badge-warning:
    background: '{colors.status-warning-bg}'
    foreground: '{colors.status-warning-fg}'
    radius: '{rounded.full}'
  badge-danger:
    background: '{colors.status-danger-bg}'
    foreground: '{colors.status-danger-fg}'
    radius: '{rounded.full}'
  badge-info:
    background: '{colors.status-info-bg}'
    foreground: '{colors.status-info-fg}'
    radius: '{rounded.full}'
  badge-neutral:
    background: '{colors.status-neutral-bg}'
    foreground: '{colors.status-neutral-fg}'
    radius: '{rounded.full}'
  badge-brand:
    background: '{colors.status-brand-bg}'
    foreground: '{colors.status-brand-fg}'
    radius: '{rounded.full}'
  alert:
    radius: '{rounded.md}'
    note: 'Tone pairs reuse badge-* background and foreground tokens; a 4px left border in the foreground colour.'
  toast:
    background: '{colors.surface-inverse}'
    foreground: '{colors.text-on-inverse}'
    radius: '{rounded.md}'
  table:
    headerBackground: '{colors.surface-muted}'
    headerForeground: '{colors.text-secondary}'
    rowBorder: '{colors.border-subtle}'
    rowSelected: '{colors.orange-tint}'
    typography: '{typography.body-sm}'
  stepper:
    activeBackground: '{colors.action-primary}'
    activeForeground: '{colors.on-action-primary}'
    doneBackground: '{colors.action-secondary}'
    doneForeground: '{colors.on-action-secondary}'
    upcomingBorder: '{colors.border-input}'
    upcomingForeground: '{colors.text-muted}'
  calendar-day:
    foreground: '{colors.text}'
    radius: '{rounded.full}'
    size: '{spacing.control-md}'
  calendar-day-selected:
    background: '{colors.action-primary}'
    foreground: '{colors.on-action-primary}'
  calendar-day-in-range:
    background: '{colors.orange-tint}'
    foreground: '{colors.text}'
  calendar-day-today:
    border: '{colors.focus-ring}'
  calendar-day-unavailable:
    foreground: '{colors.disabled-fg}'
    note: 'Struck through; never colour alone.'
  admin-sidebar:
    background: '{colors.surface-inverse}'
    foreground: '{colors.text-on-inverse}'
    activeIndicator: '{colors.gold}'
    width: '{spacing.admin-sidebar}'
  checkin-result-admit:
    background: '{colors.checkin-admit}'
    foreground: '{colors.text-on-inverse}'
    typography: '{typography.checkin-verdict}'
  checkin-result-refuse:
    background: '{colors.checkin-refuse}'
    foreground: '{colors.text-on-inverse}'
    typography: '{typography.checkin-verdict}'
  checkin-result-attention:
    background: '{colors.checkin-attention}'
    foreground: '{colors.text}'
    typography: '{typography.checkin-verdict}'
  ticket-pass:
    headerBackground: '{colors.surface-inverse}'
    headerForeground: '{colors.text-on-inverse}'
    eyebrow: '{colors.text-accent-on-inverse}'
    radius: '{rounded.modal}'
---

## Brand & Style

The conference portal is the Afrilink corporate brand at work: the same white surfaces, deep navy text, Afrilink orange and gold that the public site already uses ([tailwind.config.js](../../../tailwind.config.js), [src/index.css](../../../src/index.css)). This file adds no new brand. It adds the missing layer under the brand: semantic roles, text-safe shades and status colours, so that a delegate on a phone, a finance clerk in `/admin` and a check-in steward at a dark venue door all see one product.

Two registers share one token set:

- **Marketing register** (public site pages, event listing, archive): large display type, photography, the frosted-glass pill buttons (`.btn-glass`) over images, cream sections.
- **Application register** (checkout, delegate portal, company booker, `/admin`, `/checkin`): denser type ramp, solid buttons, white work surfaces, tables, forms. No glass, no hover-lift, no decorative motion.

Logos come from [public/brand/](../../../public/brand/): `logo-dark-bg.svg` on navy headers (ticket pass, admin sidebar, check-in), `logo-light-bg.svg` and `logo-compact-light-bg.svg` on white, `mark.svg` for the favicon and the collapsed admin sidebar.

## Colors

Raw brand values are unchanged. Components reference the semantic roles only.

- **Afrilink orange (`{colors.action-primary}`)** is the primary action fill and the selected state (radio card border, selected calendar day, active stepper step). It is not a text colour on white: white-on-orange measures 2.92:1 and orange-on-white 2.92:1, both under WCAG AA.
- **Label on orange is navy (`{colors.on-action-primary}`, 6.74:1).** Today's orange buttons carry white labels (2.92:1, fail). The portal switches the label to navy; the orange fill stays. See the open question in the run document about an alternative.
- **Orange strong (`{colors.text-link}`, `#A84A0E`)** is the orange for text: links, inline "Only 12 left" counts, eyebrows on white. 5.75:1 on white, 5.05:1 on cream, 4.81:1 on butter.
- **Navy (`{colors.text}`, `{colors.surface-inverse}`, `{colors.action-secondary}`)** carries body text (19.68:1 on white), navy headers (ticket pass, booking header, admin sidebar) and the secondary button.
- **Gold (`{colors.gold}`)** is a highlight on navy only: eyebrows on navy, the focus ring on navy (`{colors.focus-ring-inverse}`, 13.72:1), the admin active-nav marker. Gold on white is 1.43:1, so gold never carries meaning on white.
- **Cream and butter** are section and table-header backgrounds. Text on them is navy or `{colors.text-muted}` (5.66:1 on cream).
- **Greys.** `{colors.border}` (`#D1D1D1`) and `{colors.border-subtle}` are decorative dividers only. Input outlines use `{colors.border-input}` (`#8A8D99`, 3.31:1 on white) to meet the 3:1 non-text contrast rule. Inputs sit on white surfaces only.
- **Status pairs** (success, warning, danger, info, neutral, brand) are tint background plus dark foreground, each measured at 4.5:1 or more: success 6.49, warning 6.37, danger 6.80, info 7.15, neutral 5.86, brand 16.60. They replace the ad-hoc Tailwind `green-50`/`red-50`/`emerald-500` pills in today's code.
- **Check-in verdict colours** fill the whole screen: admit green with white text (7.13:1), refuse red with white text (8.31:1), attention amber with navy text (11.79:1). Each verdict also carries an icon, a word and a distinct vibration pattern, so colour is never the only signal.

| Pair | Ratio | Use |
|---|---|---|
| navy on white | 19.68 | body text |
| fg-80 on white | 13.05 | secondary text |
| fg-60 on white | 6.44 | muted text |
| navy on orange | 6.74 | primary button label |
| orange-strong on white | 5.75 | links |
| white on navy | 19.68 | inverse surfaces |
| gold on navy | 13.72 | eyebrow, focus on navy |
| grey-strong on white | 3.31 | input outline (non-text) |
| white on orange | 2.92 | **banned** |
| gold on white | 1.43 | **banned** for meaning |

## Typography

One family, Plus Jakarta Sans, as today. Two ramps:

- **Marketing ramp** (`{typography.display-h1}` to `{typography.body}`) is the existing scale, unchanged, used on the public site and the event listing.
- **Application ramp** (`{typography.title-lg}` 28 → `{typography.caption}` 12) is new and denser for forms, tables and consoles. Body in apps is 16px (`{typography.body-app}`). Form inputs are never under 16px, which stops iOS Safari zooming on focus.
- Money and counts use `{typography.numeric}` with tabular figures (`font-variant-numeric: tabular-nums`) so columns line up in tables and order summaries.
- Ticket ids, order references and EFT references use `{typography.mono}`.
- `{typography.checkin-verdict}` (40px bold) is for the check-in verdict word only ("Admit", "Refused", "Needs a name").
- Sentence case everywhere, as the brand already does. No all-caps except the 3-letter month on the event date badge.

## Layout & Spacing

Tailwind's 4px scale, unchanged. Named sizes:

- Controls: `{spacing.control-sm}` 36px (desktop dense tables only), `{spacing.control-md}` 44px (default; also the minimum touch target), `{spacing.control-lg}` 52px (checkout primary action on mobile).
- `/checkin` targets are `{spacing.checkin-target}` 64px: staff use them one-handed, often wearing a lanyard and holding a phone.
- Gutters: `{spacing.gutter-mobile}` 16px under `md`, `{spacing.gutter}` 24px above.
- Forms cap at `{spacing.form-max}` 640px wide. Admin content caps at `{spacing.content-max}` 1280px beside a `{spacing.admin-sidebar}` 256px sidebar.
- Breakpoints are Tailwind defaults (`sm` 640, `md` 768, `lg` 1024, `xl` 1280).

## Elevation & Depth

The existing two shadows stay: `card` (`0 2px 18px rgba(4,9,34,.06)`) for resting cards and `card-hover` (`0 10px 34px rgba(4,9,34,.12)`) for hover on interactive cards and for modals and popovers. In the application register, tables and form panels use a border (`{colors.border-subtle}`) with no shadow; only overlays (modal, popover, toast, drawer) are raised. The modal overlay is navy at 70% opacity with a small backdrop blur, one value everywhere (today it varies between 60%, 70%, 80% and 95%).

## Shapes

- `{rounded.full}`: buttons, badges, status pills, calendar days, stepper dots. The pill button is the brand's signature and stays.
- `{rounded.form}` 6px: inputs, selects, date fields (the existing `rounded-form`).
- `{rounded.md}` 8px: popovers, menus, alerts, toasts.
- `{rounded.card}` 12px: cards, radio cards, table containers. Today's pages mix 12px and 16px card corners; 12px wins.
- `{rounded.modal}` 16px: modals, drawers and the ticket pass.

## Components

Visual specs only. Behaviour, props and code locations live in [EXPERIENCE.md#component-library](EXPERIENCE.md#component-library).

- **Button.** Pill, `{typography.label}` at 15–16px, sentence case. Primary: `{components.button-primary}` (orange fill, navy label). Secondary: navy fill, white label. Outline: white fill, navy label, `{colors.border-input}` outline. Ghost: no fill, navy label, cream hover. Destructive: `{colors.action-danger}` fill, white label. Link: `{colors.text-link}`, underline on hover and always underlined inside running text. Glass: the existing `.btn-glass` treatment, marketing hero over photography only. Sizes sm 36 / md 44 / lg 52. Loading replaces the leading icon with a spinner and keeps the width. Disabled uses `{components.button-disabled}`, not opacity alone. The trailing arrow (today's default in `CTAButton`) is opt-in and used only for forward navigation.
- **Focus ring.** 2px `{colors.focus-ring}` outline, 2px offset, plus a 4px `{colors.focus-halo}` halo at 35% opacity (the brand's gold glow). On navy surfaces the ring is `{colors.focus-ring-inverse}`.
- **Input family** (text, email, tel, number, money, select, combobox, textarea, date field): `{components.input}`, 44px, 6px corners, `{colors.border-input}` outline. Invalid: 2px `{colors.status-danger-fg}` outline plus the error icon and message below. Read-only: `{colors.surface-muted}` fill, no outline.
- **Radio card** (ticket type choice): `{components.radio-card}`; selected adds the orange border and `{colors.orange-tint}` fill plus a filled radio dot. Sold out: neutral badge and struck price; not faded below 4.5:1.
- **Card.** `{components.card}`; muted and inverse variants. Interactive cards lift to `shadowHover`; application cards do not lift.
- **Badge / status pill.** `{components.badge-success}` and siblings; 12px semibold, 4px dot before the text, pill shape.
- **Alert.** Tone background with a 4px left rule in the tone foreground and a leading icon.
- **Toast.** Navy pill-cornered panel bottom-centre on mobile, bottom-right on desktop.
- **Modal.** `{components.modal}`; optional navy brand header (`{components.modal-header-brand}`) as in today's booking modal. Below `sm` a modal becomes a bottom sheet with 16px top corners.
- **Table.** Cream header row, 1px subtle row dividers, selected rows in orange tint, right-aligned tabular money.
- **Stepper.** Numbered dots joined by a line: done (navy dot with tick), current (orange dot, navy number), upcoming (outlined).
- **Calendar.** 44px day cells, round. Selected: orange with navy number. Range: orange tint band between orange ends. Today: navy ring. Unavailable: muted and struck through.
- **Event date badge.** The existing white tile with orange-strong 3-letter month, large day, muted year.
- **Ticket pass.** Navy header with `logo-dark-bg.svg`, gold eyebrow, perforation line, white QR panel with at least 4-module quiet zone, holder name and mono ticket id.
- **Admin sidebar.** Navy, white labels, gold left bar on the active item, `mark.svg` when collapsed.
- **Checkbox, radio, switch.** 20px boxes and dots with `{colors.border-input}` outline. When checked, they fill with `{colors.action-secondary}` and show a white tick or dot. Switches use a 44×24px track with the same fill. The hit area is the full label row, at least 44px.
- **Tabs.** Line tabs have a navy label and a 3px orange underline on the active tab. Pill tabs (the SubNavPill replacement) use `{colors.surface-inverse}` with a white label when active, and an outline when inactive. Pill tabs never use white on orange.
- **Popover, menu, tooltip.** `{components.popover}` with the `card-hover` shadow. Menu rows are 40px, with an orange-tint hover. Tooltips are navy with white 13px text, at most 240px wide.
- **Drawer.** White panel, 480px wide on the right on desktop, a bottom sheet on mobile. The header has the title and a close icon button.
- **Skeleton and spinner.** Skeleton blocks are `{colors.border-subtle}` with a 1.5s shimmer. The shimmer is off under reduced motion. The spinner is a 2px navy arc, or the label colour inside a button.
- **Empty and error states.** A centred 48px lucide icon in `{colors.text-muted}`, a `{typography.title-sm}` heading, body text, and one button.
- **StatCard.** A card with a `{typography.label}` caption, a 28px `{typography.numeric}` value and an optional delta badge. An optional 6px meter bar uses orange for sold and grey-light for capacity.
- **Order summary.** Line rows with right-aligned tabular amounts. A subtle rule sits above the VAT and total rows. The total uses `{typography.title}`.
- **EFT details card.** A muted card. Each field has a label, a mono value and an icon-only copy button.
- **Hold timer.** A neutral badge with a clock icon and mm:ss. It switches to `{components.badge-warning}` in the last 5 minutes.
- **Bulk action bar.** A navy bar pinned to the bottom of the table viewport. It shows the selected count in white and secondary-on-inverse buttons.
- **Check-in verdict.** Full-screen `{components.checkin-result-admit}` / `refuse` / `attention` with a 96px icon, the verdict word, the delegate name and ticket type.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Put navy labels on orange fills | Put white text on orange (2.92:1) |
| Use `{colors.text-link}` for orange text on light surfaces | Use `#F37121` for text, links or small icons that carry meaning on white |
| Reference semantic tokens in components | Write raw hex or Tailwind palette colours (`red-50`, `emerald-500`) in pages |
| Keep glass buttons to marketing heroes over photos | Use glass in checkout, portal, `/admin` or `/checkin` |
| Use one card radius (12px) and one modal radius (16px) | Mix `rounded-xl` and `rounded-2xl` card shells |
| Pair every status colour with text and an icon or dot | Show state by colour alone |
| Keep inputs at 16px text and 44px height | Shrink inputs to 14–15px on mobile |
| Show gold only on navy | Use gold as a focus or state signal on white |
