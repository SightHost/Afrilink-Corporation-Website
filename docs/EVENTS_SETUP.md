# Events & Ticketing — Setup Guide

The code for the Events feature is in this repo. This guide covers the parts that need
your accounts: Supabase (database), PayFast (payments), Resend (ticket emails) and
Cloudflare (hosting). Work through it top to bottom.

## How it fits together

```
Visitor's browser                Cloudflare (afrilinkcorp.co.za)              Outside services
─────────────────                ───────────────────────────────              ────────────────
/events  (static page)  ──GET──▶  /api/events ─────────────────────────────▶  Supabase (events, tickets)
"Book tickets"          ──POST─▶  /api/checkout  → reserves seats,
                                  returns a signed PayFast form
browser submits form  ─────────────────────────────────────────────────────▶  PayFast payment page
                                  /api/payfast/itn  ◀──── payment notice ────  PayFast
                                  → verifies it, marks order paid,
                                    creates tickets, queues the email
                                  outbox drain (right away + every minute)
                                    sends queued email ────────────────────▶  Resend → buyer's inbox
/events/success  ──GET─▶          /api/orders/:id  (shows "You're booked!")
/events/ticket   ──GET─▶          /api/tickets/:id (QR code page)
```

- Pages stay static (fast, cheap). Only `/api/*` runs server code: a Hono app in
  `worker/index.js` with route modules in `worker/routes/`.
- API errors are JSON `{ "error": { "code": "SOLD_OUT", "message": "…" } }`.
- An order only becomes **paid** when PayFast's server notification passes all security
  checks. The "success" page alone proves nothing, because anyone can open that URL.
- Emails are never sent straight from a request. The payment transaction writes a row to
  the `email_outbox` table, and the Worker sends it (see "Emails, the outbox and the audit
  log" below), so a Resend outage delays an email instead of losing it.
- The home page shows a scrolling **events reel** under the hero. It hides itself
  when there are no events.

| File | Purpose |
|---|---|
| `supabase/migrations/` | Database schema as Supabase CLI migrations. The first one (`…_baseline_events_schema.sql`) holds the tables, security rules, booking functions, image bucket and expiry job |
| `supabase/tests/` | pgTAP tests for the schema, run in CI |
| `supabase/events-seed-sample.sql` | Optional test events |
| `worker/` | API: events list, checkout, PayFast notifications, orders, tickets, signed links, staff status. `worker/lib/supabase.js` is the only file that reads the Supabase secret key |
| `worker/jobs/` | Scheduled work: the tax invoice PDF render (`render-documents.js`), the email outbox drain (`outbox.js`), `kick.js`, and the console's job status (`status.js`) |
| `worker/email/` | Email templates (`templates/<key>.js`) and the Resend client |
| `src/apps/console/` | Event console at `/admin/` (currently the job status panel) |
| `src/views/EventsPage.jsx` | Upcoming events and past-event gallery |
| `src/views/EventCheckoutPage.jsx` | Four-step checkout page (tickets, delegates, buyer, review and pay) |
| `src/components/EventsReel.jsx` | Home-page reel |
| `src/views/EventCheckoutResultPage.jsx`, `TicketPage.jsx` | After-payment pages, ticket with QR code |
| `wrangler.jsonc` | Cloudflare config: local dev at the top, `env.staging` and `env.production` |
| `.github/workflows/ci.yml` | Checks on every pull request; migrates and deploys staging, then production |

---

## Step 1: Paperwork (start now, approval takes days)

1. **PayFast business account:** register at payfast.co.za and complete verification
   (company docs, FICA, bank account).
2. **PayFast sandbox account:** sign up at https://sandbox.payfast.co.za for testing.
3. **Refund policy:** PayFast checks for one. Decide your rules (e.g. "refunds only if the
   event is cancelled") and add them to the site's Terms & Conditions
   (`src/components/LegalModal.jsx` → `terms`). The booking form links to those terms.
4. **POPIA:** the privacy notice already covers contact forms. Add a line that ticket buyers'
   name, email and phone are collected to issue tickets and are stored with Supabase in the
   EU/UK.

## Step 2: Create the Supabase projects

Create **two** projects: **staging** (also used for local development and sandbox testing)
and **production**. Sandbox orders then never mix with real ones. (If you want a separate
project for local work, the Supabase CLI can also run one in Docker: `npx supabase start`.)

1. supabase.com → New project. Region: **London (eu-west-2)** or **Frankfurt
   (eu-central-1)**. There is no South African region. Save the database password.
2. **Production project → upgrade to Pro (~$25/month).** Free projects pause after a week
   without traffic, which would break ticket sales between events. Pro also adds daily backups.
3. In each project: **Database → Extensions → enable `pg_cron`**.
4. **Do not paste SQL into the SQL Editor.** The schema lives in `supabase/migrations/` and CI
   applies it (Step 7). To apply it by hand once, for example before CI is set up:
   ```powershell
   npx supabase db push --remote="<connection string from step 6>"
   ```
   A project where the old `events-schema.sql` was already run by hand is fine: the baseline
   migration is safe to re-run.
5. (Staging only, optional) Run `supabase/events-seed-sample.sql` in the SQL Editor to get one
   sample upcoming event with tickets and one past event with photos.
6. **Project Settings → API Keys.** Use the new keys, not the legacy `anon` / `service_role`
   keys (the site no longer reads those). Copy:
   - **Project URL**, e.g. `https://abcd1234.supabase.co`
   - **Publishable key** (`sb_publishable_…`): safe to show; it goes in `wrangler.jsonc` vars.
   - **Secret key** (`sb_secret_…`, create one if none exists).
     ⚠️ This key bypasses all security. Only ever put it in GitHub environment secrets, Cloudflare
     secrets or `.dev.vars`, never in front-end code, git, email or chat.
   - **Connect → Session pooler** connection string (with the database password). CI uses it to
     apply migrations.
7. **Advisors → Security Advisor:** it should show no RLS warnings for the events tables.

## Step 3: PayFast settings

In **both** sandbox and live dashboards:

1. **Settings → Developer Settings → Salt Passphrase:** set a long random passphrase.
   (The signature check requires one.)
2. Note the **Merchant ID** and **Merchant Key**.
3. No URLs need to be configured in PayFast. The site sends `return_url`, `cancel_url` and
   `notify_url` with each payment.

## Step 4: Ticket emails (Resend)

1. Sign up at resend.com → **Domains → Add `afrilinkcorp.co.za`**.
2. Add the DNS records it shows in **Cloudflare → afrilinkcorp.co.za → DNS**, then click Verify.
3. **API Keys → Create** (sending access only). Copy the key.
4. The sender is set in `wrangler.jsonc` → `EVENTS_FROM_EMAIL`
   (`Afrilink Events <events@afrilinkcorp.co.za>`). Change it there if you prefer another address.

Without a Resend key, payments and tickets still work and the ticket email waits in the
`email_outbox` table (status `pending`). The Worker logs `RESEND_NOT_CONFIGURED` on every
run and sends the waiting emails as soon as a key is set. Buyers see their tickets on the
success page meanwhile.

How sending works: the payment writes the email to `email_outbox` in the same database
transaction, and the Worker sends it straight after the payment notice and again on a
one-minute schedule (Cron Trigger `* * * * *` in `wrangler.jsonc`). Each email is sent with
an `Idempotency-Key`, so a retry never delivers it twice. A failed send is tried up to 8
times in all, waiting 1, 2, 4, 8, 16, 32 then 60 minutes; Resend rejecting the email (HTTP 400 or
422) stops it at once. Rows that give up are marked `failed` and the console warns about them.

## Step 5: Cloudflare login

Wrangler (Cloudflare's deploy tool) must be logged in on the computer you deploy from.

```powershell
npx wrangler login        # approve in the browser; wait for "Successfully logged in"
npx wrangler whoami       # should show your account
```

If login keeps failing on Windows, use an API token instead: Cloudflare → My Profile →
API Tokens → Create Token → **Edit Cloudflare Workers** template → choose your account
and the `afrilinkcorp.co.za` zone, then:

```powershell
setx CLOUDFLARE_API_TOKEN "your-token"     # then open a new terminal
```

## Step 6: Test locally with the PayFast sandbox

1. Copy `.dev.vars.example` to `.dev.vars`. Fill in your **staging** Supabase URL,
   publishable key and secret key, and your **sandbox** PayFast merchant ID, key and passphrase.
2. PayFast must reach your computer to send the payment notification. Start a free
   Cloudflare Tunnel in a second terminal:
   ```powershell
   winget install --id Cloudflare.cloudflared
   cloudflared tunnel --url http://localhost:8787
   ```
   Copy the `https://….trycloudflare.com` address it prints into `SITE_URL` in `.dev.vars`.
3. Run the site with its API:
   ```powershell
   npm run dev:api
   ```
4. Open the **tunnel address** (not localhost) → `/events/` → Book tickets → pay with the
   sandbox wallet.
5. Check that you get:
   - [ ] the "You're booked!" page with ticket links,
   - [ ] the order showing `paid` in Supabase → Table Editor → `orders`, with rows in `tickets`,
   - [ ] the ticket email (if a Resend key is set),
   - [ ] a cancelled payment showing "Payment not completed" and the order becoming `failed`,
   - [ ] the home page showing the events reel.
6. Logs: the `npm run dev:api` terminal prints any rejected PayFast notification with the
   reason.

For working on page design only, `npm run dev` runs the normal hot-reload server.
It forwards `/api` calls to `npm run dev:api` if that is running in another terminal.

## Step 7: Environments, CI and the first deploys

Deploys run from GitHub Actions (`.github/workflows/ci.yml`). Every pull request runs lint,
the Worker tests, the import guard and the pgTAP database tests. Every push to `main` then
applies the migrations to **staging** and deploys the staging Worker; **production** follows
only after someone approves it in GitHub.

1. Edit `wrangler.jsonc`:
   - `env.staging.vars`: staging `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
   - `env.production.vars`: production `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
     Leave `PAYFAST_MODE` as `"sandbox"` for now.
   - `env.staging.vars.SITE_URL`: `https://afrilink-corporation-staging.<your-subdomain>.workers.dev`.
     Set it before the first staging deploy, because the deploy job refuses to run while the
     placeholder is there. Your subdomain is in the Cloudflare dashboard under
     **Workers & Pages → Overview → Subdomain**.
   - `TURNSTILE_SITE_KEY` in each environment's `vars`: the Turnstile site key from
     [Sign-in, roles and the first admin](#sign-in-roles-and-the-first-admin), item 1.
2. Cloudflare → My Profile → API Tokens → Create Token → **Edit Cloudflare Workers** template,
   scoped to your account and the `afrilinkcorp.co.za` zone.
3. GitHub → repository **Settings → Environments**: create `staging` and `production`.
   On `production`, tick **Required reviewers** and add the people who approve releases.
4. In **each** environment add these secrets, with that environment's values:

   | Secret | Value |
   |---|---|
   | `CLOUDFLARE_API_TOKEN` | the token from item 2 |
   | `SUPABASE_DB_URL` | session pooler connection string of that environment's Supabase project |
   | `SUPABASE_SECRET_KEY` | that project's secret key |
   | `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE` | sandbox values (production too, until Step 8) |
   | `RESEND_API_KEY` | the Resend key |
   | `TURNSTILE_SECRET_KEY` | that environment's Cloudflare Turnstile secret key (the deploy fails without it) |
   | `LINK_SIGNING_SECRET` | a random secret of at least 32 characters, different per environment: `openssl rand -base64 48`. It signs the links in emails (`/api/links/…`); changing it breaks links already sent |

   The deploy fails, naming the secret, if any of the Worker secrets is missing
   (`secrets.required` in `wrangler.jsonc`).
   The deploy jobs also refuse to run while `wrangler.jsonc` still holds that environment's
   `YOUR-…` placeholders (item 1).

   Backups: the production deploy backs up production to Cloudflare R2 right before it
   migrates, and a nightly `Backups` workflow does the same. They need a `backup`
   environment, a `restore` environment, the variable `SUPABASE_URL` on `production`, the
   environment secrets `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (in `backup`, `restore` and
   `production`) and the repository variables `R2_ACCOUNT_ID`, `BACKUP_AGE_RECIPIENT`. Set them up with
   [docs/BACKUPS.md](BACKUPS.md) before the first production deploy, or that deploy stops at
   the backup step.
5. Merge to `main`. Watch **Actions → CI**: staging deploys, then production waits for approval.
6. Do one sandbox purchase on staging, then (after approving production) on
   https://afrilinkcorp.co.za/events/. Watch the logs live with
   `npx wrangler tail --env production`. Then delete the test order and tickets in Supabase.

7. If the production Worker was deployed before with the legacy key, remove that secret once
   the new deploy is live (skip this if it was never set):
   ```powershell
   npx wrangler secret delete SUPABASE_SERVICE_ROLE_KEY --env production
   ```

8. **Cloudflare Access for the console** (Zero Trust is free up to 50 users). In Cloudflare
   → Zero Trust → **Access → Applications → Add an application → Self-hosted**:
   - Domains: `afrilinkcorp.co.za/admin`, `afrilinkcorp.co.za/api/admin`,
     `www.afrilinkcorp.co.za/admin` and `www.afrilinkcorp.co.za/api/admin` (production serves
     both hostnames; for staging, the same paths on the staging hostname in a second application).
     Do **not** add `/checkin` or `/account`: check-in staff and delegates use the portal sign-in
     only, so temporary venue staff need no Zero Trust seat (AD-7).
   - Policy: allow the Afrilink staff email domain plus any named outside staff.
   - Copy the application's **Application Audience (AUD) tag**, and your team domain from
     Zero Trust → Settings → Custom Pages (`<team>.cloudflareaccess.com`).
   - Put them in `wrangler.jsonc` → that environment's `vars` → `ACCESS_AUD` and
     `ACCESS_TEAM_DOMAIN`, then merge and deploy.

   The Worker checks the Access token itself on every `/api/admin/*` request, before the portal
   sign-in and the staff role (next section). While either value is empty, `/api/admin/*`
   answers 401 and the console shows "Sign in through Cloudflare Access to see job status."

Emergency deploy from your machine (after `npx wrangler login`, Step 5):
`npm run deploy:staging` or `npm run deploy:production`. Secrets for a manual deploy are set
with `npx wrangler secret put <NAME> --env production`. A bare `npx wrangler deploy` is
refused on purpose.

## Sign-in, roles and the first admin

Everyone signs in at `/account/sign-in` with a 6-digit code sent to their email. There are no
passwords and no sign-in links. An invisible Cloudflare Turnstile check runs on the form (no
puzzle). Roles live in the `user_roles` table and are checked by the database on every request:

| Role | Opens |
|---|---|
| `admin` | the console, check-in for every event, job status; grants and revokes roles |
| `event_team` | the console, check-in for every event |
| `finance` | the console |
| `checkin_staff` (per event) | `/checkin/` for that event |
| `delegate`, `company_booker`, or no role | `/account/` only |

Do these once for **staging**, check them, then repeat for **production**.

1. **Turnstile.** Cloudflare → **Turnstile → Add widget**. Name it after the environment,
   add its hostnames (staging: the workers.dev hostname; production: `afrilinkcorp.co.za` and
   `www.afrilinkcorp.co.za`), choose **Invisible**. Copy the **Site Key** into `wrangler.jsonc`
   → that environment's `vars` → `TURNSTILE_SITE_KEY` (it replaces `YOUR-STAGING-…` /
   `YOUR-PRODUCTION-…`; the deploy refuses to run until it does). Keep the **Secret Key** for
   item 4. Locally, `wrangler.jsonc` and `supabase/config.jsonc` already hold Cloudflare's
   always-pass test keys.

   Local sign-in against `npx supabase start` (Docker) also needs an ES256 signing key, or local
   Auth signs HS256 tokens that the Worker refuses: run
   `npx supabase gen signing-key --algorithm ES256` (writes `supabase/signing_keys.json`, which is
   gitignored) and uncomment `"signing_keys_path": "./signing_keys.json"` in your working copy of
   `supabase/config.jsonc`. Do not commit that line: CI has no key file.
2. **Signing keys.** Supabase → **Project Settings → JWT Keys**: the project must sign with an
   asymmetric **ECC (P-256)** key (ES256). If it still shows a legacy HS256 secret as the
   current key, create a standby ECC key and rotate to it. Check
   `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` lists a key with
   `"alg":"ES256"`. The Worker accepts ES256 tokens only, so sign-in looks broken
   ("Sign in to continue") until this is done.
3. **Auth email through Resend.** In Resend, verify the transactional sending subdomain for the
   sign-in emails and create an API key with sending access. In `supabase/config.jsonc` →
   `remotes` → this environment, replace `project_id` (`replacestagingrefxxx` /
   `replaceproductionref`) with the project ref, check `site_url`, and replace `admin_email`
   (`YOUR-AUTH-SENDER@YOUR-TRANSACTIONAL-SUBDOMAIN`) with the sender address on that subdomain.
4. **Push the auth settings** (6-digit code valid 10 minutes, email confirmation required, the
   code-only templates in `supabase/templates/` for all six Auth emails, Turnstile, Resend SMTP
   with a 100-an-hour email limit, and the access-token hook):
   ```powershell
   npx supabase login
   $env:SUPABASE_AUTH_CAPTCHA_SECRET = "<Turnstile secret key from item 1>"
   $env:RESEND_API_KEY = "<Resend key from item 3>"
   npx supabase config push --project-ref <project-ref>
   ```
   The same settings can be set by hand in the dashboard instead: **Authentication → Emails**
   (paste `supabase/templates/confirmation.html` into "Confirm signup" and
   `supabase/templates/magic-link.html` into "Magic Link", subject "Your Afrilink sign-in
   code", and likewise `recovery.html`, `email-change.html`, `invite.html` and
   `reauthentication.html` into "Reset Password", "Change Email Address", "Invite user" and
   "Reauthentication", so no email ever carries a link), **Authentication → Providers → Email**
   (OTP length 6, expiry 600 seconds, **Confirm email** on), **Authentication → Rate Limits**
   (emails sent: 100 an hour),
   **Authentication → Attack Protection** (Turnstile, the secret key), **Authentication → SMTP**
   (`smtp.resend.com`, port 465, user `resend`, the Resend key as password) and
   **Authentication → Hooks → Customize Access Token** (`public.custom_access_token_hook`).
   The hook needs the E01 migration, so merge it first (CI applies it).
5. **Check the email.** Open `/account/sign-in` on the environment and ask for a code. The email
   must show 6 digits and contain no link or web address. Enter the code; you land on
   `/account/`. **Confirm email** stays on: a new address gets the "Confirm signup" email with
   its code, and entering that code both confirms and signs in. This stops anyone creating a
   confirmed account for an address they do not own, which matters because the first-admin
   script and role grants find people by email.
6. **The first admin.** The person must have signed in once (item 5). Open Supabase → **SQL
   Editor**, paste `scripts/grant-first-admin.sql`, replace `REPLACE-WITH-FIRST-ADMIN-EMAIL`
   with their email and run it. It refuses to run if an admin already exists. The audit log
   records this one insert with `source = 'sql'` (expected). The admin then signs out and in.
7. **Other roles.** Until the console's user screens arrive (E06), an admin grants roles from
   the SQL Editor, acting as themselves so the audit log names them:
   ```sql
   begin;
   select set_config('request.jwt.claims', json_build_object('role', 'authenticated',
     'sub', (select id from auth.users where email = '<admin email>' and email_confirmed_at is not null))::text, true);
   select public.grant_role((select id from auth.users where email = '<person email>' and email_confirmed_at is not null), 'event_team');
   -- check-in staff need the event id:  ..., 'checkin_staff', <event id>);
   -- remove a role:  select public.revoke_role(<same arguments>);
   commit;
   ```
   The person must have signed in once first (`USER_NOT_FOUND` otherwise). A role takes effect
   on their next request; the last admin cannot be removed (`LAST_ADMIN`). Never insert into
   `user_roles` by hand: such edits are flagged `source = 'sql'` in the audit log (OKR-4).
8. **Check the gates** on the environment:
   - [ ] signed out, `/admin/` asks for Cloudflare Access, then sends you to sign-in;
   - [ ] a delegate (or anyone without a staff role) who passes Access sees "This page is for the
     Afrilink event team.";
   - [ ] an admin sees the console and its **Job status** panel; event team and finance see the
     console with "Job status is shown to admins only.";
   - [ ] `/checkin/` never asks for Cloudflare Access; without a check-in role it says "This
     page is for Afrilink check-in staff.";
   - [ ] `/events/`, checkout and existing ticket links still work without signing in.

## My Tickets and delegate records

Migration `supabase/migrations/20261215010000_e01_delegates.sql` adds the delegate record
behind `/account/` (My tickets, ticket detail, Profile). Apply it with the other migrations
(`npx supabase db push`, staging first).

- **One delegate per email.** `delegates` holds one row per lower-cased, trimmed email. The buyer's
  and each ticket holder's delegate is created at the checkout pay step (nothing changes if one
  already exists). Checkout never needs an account.
- **Backfill.** The migration creates a delegate for every email that already has a paid order
  (name and phone from the latest paid order) and links confirmed accounts with the same email.
  It writes no audit rows; the migration file is the record.
- **Linking to an account.** An account links to the delegate with the same *verified* email:
  when the person confirms their sign-in code, or when they pay while signed up. A delegate's
  email never changes from the portal; the Profile page shows it read-only.
- **Email change.** If an account's email changes, the old delegate is unlinked (audit row
  `unlink_delegate`) and the delegate of the new verified email, if any, is linked. The old
  delegate keeps its email and tickets. To move tickets to a corrected email, contact the
  developers (an audited admin correction is not built yet). A link failure only raises a
  database warning `DELEGATE_LINK_FAILED`; sign-in and payment always go through.
- **Who sees a ticket.** The named delegate on the ticket, or the buyer of its order
  (`can_see_ticket`). Older tickets have no named delegate, so they show for the buyer.
  `/events/ticket/?id=` links keep working for anyone with the link.
- **Offline.** My tickets keeps the last loaded list on the device, so QR codes open at the
  door without signal. Signing out removes it.
- **OKR-3 (self-service share).** Each ticket list, ticket view and details save writes one
  `portal_actions` row (ids only). After the event, in the SQL editor:
  ```sql
  select action, count(*) from portal_actions group by action;
  ```

## Step 8: Go live

1. Replace the three `PAYFAST_*` secrets in the GitHub `production` environment with your
   **live** merchant ID, key and passphrase.
2. In `wrangler.jsonc` set `env.production.vars.PAYFAST_MODE` to `"live"`, merge to `main`
   and approve the production deploy. Staging stays on the sandbox.
3. Buy one real R5–R10 ticket (create a cheap hidden test ticket type), check the money,
   ticket and email, then refund it from the PayFast dashboard.
4. Remove any sample data: `delete from events where slug like 'sample-%';`

## Running events day to day (Supabase Table Editor)

**Add an upcoming event**
1. **Storage → event-media** → upload the cover image → click it → **Get URL**.
2. **Table Editor → events → Insert row**: `slug` (lowercase-with-dashes, used in links),
   `title`, `summary` (1–2 lines), `description`, `venue`, `city`, `starts_at`, `ends_at`,
   `cover_image_url` (the URL from step 1), `featured` (leads the home reel).
   Leave `published` **false** until it's ready.
3. **ticket_types → Insert row** for each tier: `event_id`, `name`, `description`,
   `price_cents` (R350 = `35000`; minimum `500`; VAT included), `capacity`, optional
   `sales_start_at` and `sales_end_at`, optional early-bird `early_bird_price_cents` and
   `early_bird_ends_at` (both or neither), `sort_order`.
4. Set the event's `published` to **true**. It appears on the site within about a minute.

**Add photos after an event**
Upload them to `event-media` (one folder per event is tidy), then add rows to
**event_media** (`event_id`, `url`, `caption`, `sort_order`). Once `starts_at`/`ends_at`
has passed, the event moves to the Past events gallery automatically.

**See sales:** `orders` (filter `status = paid`) and `tickets`. For a quick report, use
SQL Editor:
```sql
select e.title, tt.name, tt.capacity, a.remaining,
       count(t.id) filter (where t.voided_at is null) as issued,
       sum(t.gross_cents) filter (where t.voided_at is null) / 100.0 as revenue_rand
from ticket_types tt join events e on e.id = tt.event_id
join ticket_availability a on a.ticket_type_id = tt.id
left join tickets t on t.ticket_type_id = tt.id
group by e.title, tt.name, tt.capacity, a.remaining order by e.title;
```
(The stored `sold` counter is gone since E02: availability is capacity minus non-void
tickets minus live seat holds.)

**At the door:** each ticket's QR code holds `AFRILINK-TICKET:<ticket id>`. For now, look the
ID up in `tickets` and fill in `checked_in_at`. A scanner page for staff phones is a good
next step (see below).

**Refunds:** refund in the PayFast dashboard, then set the order's `status` to `failed` and
set `voided_at` on its tickets, which returns the seats to sale. (Both edits appear in the
audit log as `source = 'sql'` until E04 adds the refund screens.)

## Behaviour worth knowing

- **Seat holds:** choosing tickets reserves the seats for 30 minutes (`card_hold_minutes`).
  Unpaid orders expire automatically (pg_cron runs `expire_unpaid_orders()` every 10
  minutes, which audits each expiry and releases the holds) and the seats return to sale;
  a lapsed hold stops counting against availability straight away. When a buyer goes back
  and changes their choice (or chooses again after "sold out"), the new hold replaces their
  earlier order: that order is expired and its seats released at once, so one buyer never
  holds two sets of seats.
- **Late payments:** if someone pays after their hold expired, they still get their tickets,
  because they have paid. In rare cases this can put an event one or two over capacity.
- **Duplicate notifications:** PayFast retries notifications. The database function ignores
  repeats and queues the email only once, so nobody gets charged-but-double-ticketed or
  double-emailed.
- **Email delays:** an email normally goes out within seconds of payment. If Resend is down
  it is retried automatically (see Step 4); nothing is lost.
- **GitHub Pages copy:** the GitHub Pages build has no `/api`, so its Events page shows
  "We couldn't load events" and the home reel stays hidden. The real site is on Cloudflare.
- **PayFast IP check:** notifications are only accepted from PayFast's servers. The check
  cannot be switched off; the accepted ranges are configuration (see "Checkout and PayFast
  (E02)", IP-range upkeep).

## Checkout and PayFast (E02)

Checkout is a page, `/events/checkout/?event=<slug>`, with four steps: Tickets, Delegates,
Your details, Review and pay. Choosing tickets holds the seats for 30 minutes (the page
shows "Seats held for mm:ss"); each ticket names one delegate, who gets their own ticket
email once PayFast confirms the payment. Prices include VAT and there is no booking fee.

**Settings to replace before sales open.** The E02 migration seeds the `settings` table.
Every row whose `description` starts with `PLACEHOLDER:` must be replaced (SQL Editor):
```sql
select key, value, description from settings where description like 'PLACEHOLDER:%';
update settings set value = '"finance@afrilinkcorp.co.za"', updated_at = now()
 where key = 'finance_alert_email';            -- the mailbox for PayFast notice alerts
update settings set value = '{"legal_name": "...", "vat_number": "...", "address": "..."}', updated_at = now()
 where key = 'supplier_details';                -- OQ-6; printed on tax invoices (story 3)
```
**Tax invoices.** Every payment issues one tax invoice in the same database transaction
(`documents` table, numbers `INV-000001` onwards with no gaps). The invoice is a frozen copy
of the supplier details, the buyer and the lines as they were at payment: later edits never
change it, and no one can update or delete it. So set `supplier_details` **before** the first
real sale. The seeded placeholder values are not empty, so an invoice issued with them
renders and is emailed with the placeholder text on it. `address` may be one string with
line breaks, or use `"address_lines": ["...", "..."]`.

The Worker renders each invoice to a PDF once (straight after the payment notice and on the
one-minute schedule), stores it in the private `documents` bucket and emails the buyer a
link that opens it for 90 days without signing in. The email never attaches the PDF. If the
supplier legal name, VAT number or address is missing, no PDF is made, no email is sent and
the console shows a warning naming the invoice; that invoice is not retried, because its
copy of the supplier details cannot change. Orders above R 5 000,00 must give a billing
address at checkout; a buyer VAT number is optional.

`individual_order_limit` (default 10, OQ-11) and `card_hold_minutes` (default 30) can be
changed the same way. The VAT rate lives in `tax_rates` (1500 basis points = 15% from
2018-04-01); a rate change is a new row with its `effective_from`, never an edit.

**Turnstile secret.** The Worker verifies the checkout Turnstile token itself, so each
environment needs the widget's secret as the Worker secret `TURNSTILE_SECRET_KEY` (GitHub
environment secret of the same name; CI uploads it on deploy and the deploy fails without
it). It is the same widget whose site key is `TURNSTILE_SITE_KEY` in `wrangler.jsonc`.

**Sandbox run (staging).** With the PayFast sandbox merchant, passphrase and the Turnstile
secret set on staging:
1. Publish a test event with a ticket type that has an early-bird price.
2. On the staging site press **Book tickets**, choose 2 early-bird tickets, name two people
   (two inboxes you can read), tick or leave the consent box, and pay with the sandbox card.
3. Back on the site, the result page shows "You're booked" with one ticket link per person.
4. Check in SQL Editor:
```sql
select status, paid_at, pf_payment_id from orders where id = '<order id>';
select delegate_id, gross_cents, vat_cents from tickets where order_id = '<order id>';
select method, amount_cents, fee_cents from payments where order_id = '<order id>';
select template, recipient, status from email_outbox where order_id = '<order id>';
select received_at, outcome, checks from payment_notices where order_id = '<order id>' order by received_at;
```
   Expect: `paid`; two tickets, each with its delegate and amounts; one payment with
   PayFast's fee in `fee_cents`; two `delegate-ticket` emails `sent`; one notice `applied`
   with every check `pass`.

**5× ITN replay check (high-risk release check).** In the PayFast sandbox dashboard, open
the paid transaction and press **Resend ITN** five times. The replays must come from
PayFast's own servers: a notice re-sent from your own machine fails the source-IP check
(`ip_rejected`, 400, plus a finance alert) and proves nothing. Each of the five replies must
be 200. Then:
```sql
select count(*) from payments where order_id = '<order id>';                -- 1
select count(*) from tickets where order_id = '<order id>';                 -- 2
select count(*) from email_outbox where order_id = '<order id>'
   and template = 'delegate-ticket';                                         -- 2
select outcome, count(*) from payment_notices where order_id = '<order id>'
 group by outcome;                                                           -- every replay stored
```
Expect one payment, two tickets and two emails. Every replay is stored as its own
`payment_notices` row (with its check results, outcome `applied`) and answered 200;
`apply_payment` returns the first result and writes nothing new.

**What the notice handler answers.** 200 for a processed or repeated notice (outcomes
`applied`, `not_applicable`, `failed_order`, `ignored`); 400 for a notice that fails a
content check (`rejected`: signature, merchant, amount, validate reply) or a bad/unknown
order id; 400 `ip_rejected` when only the source IP failed (one `finance-alert` email per
PayFast payment id goes to `finance_alert_email`); 500 `check_error` when a DNS lookup or
the validate postback could not run, and 500 for internal errors (for example a `COMPLETE`
notice without a `pf_payment_id`), so PayFast retries. A `CANCELLED`/`FAILED` notice is
`failed_order` only when it changed a pending order; for an order that is already paid,
expired or failed it is `ignored`. Logs hold ids and codes only.

**OKR queries.**
```sql
select * from checkout_completion_by_event;  -- OKR-1: started, paid, completion per event
select * from payfast_fee_share;             -- OKR-8: PayFast fees ÷ PayFast takings
```
Both views are readable with the secret key (SQL Editor, Worker) only.

**IP-range upkeep.** An ITN from an IP inside `PAYFAST_ITN_SOURCE_RANGES` (comma-separated
CIDRs in each environment's `vars`; empty = PayFast's published list in
`worker/payfast.js`) passes without DNS; any other IP passes only if a PayFast host
(`www`, `sandbox`, `w1w`, `w2w`.payfast.co.za) resolves to it. When PayFast announces new
ranges, or finance gets a "PayFast notice needs a look (itn_source_ip)" email for an IP
PayFast confirms is theirs, add the range to `PAYFAST_ITN_SOURCE_RANGES` and deploy:
PayFast's next retry then applies the payment. Never add a range you have not confirmed
with PayFast.

## Emails, the outbox and the audit log

**Console warnings.** `/admin/` shows admins a **Job status** panel (from
`/api/admin/ops-status`, behind Cloudflare Access and the portal sign-in). It warns when:
- an email has waited more than 15 minutes to send (`OUTBOX_STALE`);
- the email sender has not run for over an hour, or never ran (`HEARTBEAT_STALE`). The
  sender writes a heartbeat to `job_heartbeats` every minute, so this means the Cron Trigger
  is not running or cannot reach the database;
- an email failed after every retry (`OUTBOX_FAILED`). Look in SQL Editor:
  ```sql
  select id, template, order_id, attempts, last_error, created_at
    from email_outbox where status = 'failed' order by created_at desc;
  ```
  `last_error` holds only the HTTP status and Resend's error name. To try a failed email
  again, fix the cause, then `update email_outbox set status = 'pending', attempts = 0,
  next_attempt_at = now() where id = '<id>';`.

**Signed links.** Emails will carry links like `/api/links/documents/<id>?exp=…&sig=…`
(tax invoices, from E02) and `/api/links/unsubscribe/…` (E07), signed with
`LINK_SIGNING_SECRET`. A valid document link redirects to the PDF; an unsubscribe link answers 404 until E07 lands. A tampered link
answers 403 `LINK_INVALID`, an old one 403 `LINK_EXPIRED`.

**Audit log.** Every change made by the portal's database functions (checkout, payment,
cancelled payment, order expiry, email sending) writes a row to `audit_log` in the same
transaction: who (`actor_kind` `system` + `job`, or `user` + `actor_id`), when
(`occurred_at`), what (`action`, `entity`, `entity_id`) and which fields changed
(`changed_fields`). It never holds names, emails or other values. The table is append-only:
nobody can update, delete or truncate it.

Edits made by hand to `orders` or `tickets` (Table Editor or SQL Editor) are recorded too,
with `source = 'sql'`. To see them:
```sql
select occurred_at, db_role, action, entity, entity_id, changed_fields
  from audit_log where source = 'sql' order by occurred_at desc;
```
Each one is a step the console should eventually take over (OKR-4), so keep them rare.

## Suggested next steps

1. **Door check-in page:** staff-only `/admin/checkin` with a phone-camera QR scanner,
   protected by Cloudflare Access (free for up to 50 staff).
2. **Admin dashboard:** create events and upload photos without using Supabase directly.
3. **Free / RSVP events:** registration without payment (currently every ticket must cost at least R5).
4. **Discount codes and early-bird pricing.**
