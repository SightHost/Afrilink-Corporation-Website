# Cloudflare — round 1 digest (accessed 2026-12-08)
## Findings
- Workers Free: $0, 100,000 req/day (UTC reset), 10 ms CPU/invocation; overage → Error 1027 | https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/workers/platform/limits/ | Cloudflare | 2026-12-03 / 2026-11-25 | high | pricing/limit
- Workers Paid: $5/mo min; 10M req/mo incl then $0.30/M; 30M CPU-ms incl then $0.02/M CPU-ms; no egress/duration charge | .../workers/platform/pricing/ | Cloudflare | 2026-12-03 | high (one source) | pricing
- Paid CPU per HTTP request default 30 s, configurable to 5 min | .../limits/ | 2026-11-25 | high | limit
- Subrequests: Free 50/request; Paid 10,000 default | .../limits/ | high | limit
- Worker size 64 MiB uncompressed both plans; "no compressed size limit" | .../limits/ | high | limit
- Workers/account 100/500; env vars 64/128 (5 KB each); memory 128 MB; static asset files 20,000/100,000 each ≤25 MiB | .../limits/ | high | limit
- Static asset requests free and unlimited (except Workers Caching hits) | .../pricing/ | high | pricing
- assets.directory, run_worker_first (bool or route patterns e.g. /api/*), not_found_handling (single-page-application | 404-page | none) | https://developers.cloudflare.com/workers/wrangler/configuration/ | undated | high | capability
- wrangler.jsonc recommended for new projects; compatibility_date required; nodejs_compat via compatibility_flags | .../configuration/ | undated | high/medium | version
- Cron Triggers: Free 5/account, Paid 1,000; billed as normal requests; triggers.crons | .../limits/ + .../pricing/ | high | limit
- Queues on Free: 10,000 ops/day, 24 h retention; Paid 1M ops/mo then $0.40/M | .../pricing/ | 2026-12-03 | high (one source) | pricing
- KV Free: 100k reads/day, 1k writes/day, 1 GB; Paid 10M reads/mo, 1M writes/mo, 1 GB | .../pricing/ | high | pricing
- Durable Objects (SQLite) on Free: 100k req/day, 5 GB; Paid 1M req/mo +$0.15/M | .../pricing/ | high | pricing
- Rate Limiting binding: ratelimits {name, namespace_id, simple{limit, period 10|60}}; per-location, approximate; DO recommended for strict global; Wrangler ≥4.36.0 | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ | 2026-11-12 | high | capability
- [inference, medium] exactly-once idempotency → Durable Objects rather than KV.
- Zero Trust Free: $0 up to 50 users, includes Access, 24 h logs; PAYG $7/user/mo | https://www.cloudflare.com/plans/sase-zero-trust/ ; blog.cloudflare.com/teams-plans | Cloudflare | undated | high | pricing
- Access JWT validation in Worker: Cf-Access-Jwt-Assertion header; JWKS at https://<team>.cloudflareaccess.com/cdn-cgi/access/certs (rotates ~6 weeks); check iss/aud/exp/nbf; jose example; ctx.access limited with Static Assets | https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/ | 2026-11-17 | high | capability
- Turnstile siteverify: POST https://challenges.cloudflare.com/turnstile/v0/siteverify (secret, response, remoteip, idempotency_key); tokens 300 s, single use; check hostname/action | https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ | 2026-12-01 | high | capability
- routes with custom_domain: true attaches Worker to a Custom Domain | .../configuration/ | high | capability
- Environments env.<name>, deploy --env; bindings/vars not inherited; secrets.required; .dev.vars(.<env>) locally | .../configuration/ | high | process
- observability.enabled persists Workers Logs; Observability pricing from 2026-12-01, no figures; Logpush Paid-only $0.05/M after 10M | .../configuration/ ; .../pricing/ | medium/high | pricing
## Leads
Observability pricing page; Queues on Free confirmation; Turnstile plans page; Access self-hosted path apps and OTP/Google IdPs; DoH from Workers; wrangler secret put syntax.
## Looked for but could not find
Turnstile pricing (belief: free unlimited, unverified); Access path scoping + IdPs (belief: supported, unverified); DoH/CF-Connecting-IP; Workers Logs on Free; second source for $5 Paid, Queues, Logpush.
