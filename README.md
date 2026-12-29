# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Deploying to Cloudflare

The site is a static Astro build served by one Cloudflare Worker, which also answers `/api/*` (config in `wrangler.jsonc`, code in `worker/`).

There are two environments, each with its own Worker and Supabase project:

| Environment | Worker | Deploys |
|---|---|---|
| `staging` | `afrilink-corporation-staging` on workers.dev, PayFast sandbox | automatically on every push to `main` |
| `production` | `afrilink-corporation` on afrilinkcorp.co.za | after staging, once a reviewer approves the `production` environment in GitHub |

- **CI (`.github/workflows/ci.yml`):** every pull request and push to `main` runs `npm run lint`, `npm test` (Worker tests), `npm run guards` and the pgTAP database tests. On `main` it then applies the Supabase migrations and deploys staging, then production.
- **Required GitHub setup:** environments `staging` and `production` (give `production` required reviewers), each with the secrets `CLOUDFLARE_API_TOKEN`, `SUPABASE_DB_URL`, `SUPABASE_SECRET_KEY`, `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `RESEND_API_KEY` and `LINK_SIGNING_SECRET`. See `docs/EVENTS_SETUP.md`.
- **From your machine (emergency only):** `npx wrangler login` once, then `npm run deploy:staging` or `npm run deploy:production`. A bare `npx wrangler deploy` is refused on purpose: the top-level config is for local development only.
- **Database changes:** add a migration with `npx supabase migration new <name>` under `supabase/migrations/`; never edit the schema in the Supabase dashboard.

Local checks before a pull request:

```sh
npm run lint
npm test                # Worker tests in the Workers runtime
npm run guards          # systemClient import guard (AD-3) and legacy-key check
npm run test:guards     # tests for the guard itself
npx supabase test db    # pgTAP; needs Docker and `npx supabase start`
```

## Google Antigravity CLI

Install the `agy` CLI once on Windows with PowerShell:

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

From the repository root, start an Antigravity session with:

```sh
npm run antigravity
```

The CLI starts in this project directory. On first launch, complete its setup and confirm that you trust the workspace. For other operating systems, see the [official installation guide](https://antigravity.google/docs/getting-started).
If `agy` is not recognized after installation, restart your terminal so it picks up the updated PATH.
