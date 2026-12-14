# Resend + libraries — round 1 digest (accessed 2026-12-08)
## Findings
- Resend Free: $0, 3,000/mo, 100/day cap, 3 domains, 30-day retention, no overage | https://resend.com/pricing | Resend | undated | high (one source) | pricing
- Resend Pro: $20/mo 50k or $35/mo 100k; overage $0.90/1,000; no daily limit; 10 domains | resend.com/pricing | high | pricing
- Scale from $90/mo; dedicated IP $30/mo add-on above 3,000/day | resend.com/pricing | high | pricing
- Marketing product priced by contacts: Free 1,000 contacts; Pro Marketing from $40/mo for 5k | resend.com/pricing | medium | pricing
- API rate limit 10 req/s per team (raisable); 429 when exceeded | https://resend.com/docs/api-reference/introduction | high | limit
- User-Agent header required (403 code 1010 otherwise) | api-reference/introduction | high | capability
- Attachments via content (base64/buffer) or path (URL); max 40 MB after base64; ≤50 recipients | https://resend.com/docs/api-reference/emails/send-email | high | limit
- Idempotency-Key header, ≤256 chars, 24 h expiry | send-email | high | capability
- Scheduled sending; tags | send-email | high | capability
- Batch: ≤100 emails/call; no attachments in batch | https://resend.com/docs/dashboard/emails/batch-sending (summary) | medium | limit
- Resend Workers guide uses npm resend SDK; react param "Node.js only" conflict — pre-render HTML or REST via fetch | https://resend.com/docs/send-with-cloudflare-workers | medium | capability
- Sending regions incl us-east-1 (default), eu-west-1, sa-east-1; region fixed per domain; multi-region on all plans per changelog; account data in US | https://resend.com/docs/dashboard/domains/regions ; https://resend.com/changelog/multi-region-for-everyone | medium | capability
- BarcodeDetector experimental, not Baseline, HTTPS only | https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector | MDN | high | capability
- BarcodeDetector: iOS Safari off by default, Firefox none, Chrome Android yes | https://caniuse.com/mdn-api_barcodedetector | high | capability
- html5-qrcode in maintenance mode, seeking owners, PRs not merged, 245 open issues | https://github.com/mebjas/html5-qrcode | medium (one source) | maintenance
- barcode-detector polyfill (Sec-ant) on zxing-wasm v2; wasm from jsDelivr by default, self-host via prepareZXingModule; v3.2.x | https://github.com/Sec-ant/barcode-detector (summary) | medium | version
- Browser Rendering: Free 10 browser-min/day; Paid 10 browser-hours/mo then $0.09/h, 10 concurrent | https://developers.cloudflare.com/browser-rendering/pricing/ | 2026-11-20 | high | pricing
- Browser Rendering PDF via Puppeteer page.pdf() | https://developers.cloudflare.com/browser-rendering/how-to/pdf-generation/ (summary) | medium | capability
- pdf-lib pure JS works on Workers; custom font embedding issue reported | webflow blog; boxpdf; github hopding/pdf-lib | low-medium | capability
- modern-pdf-lib lists Workers support | jsDelivr README | low | version
- OWASP CSV injection: prefix ' and quote fields; triggers = + - @ tab CR; not fully reliable in Excel | https://owasp.org/www-community/attacks/CSV_Injection ; https://symfony.com/cve-2021-41270 | medium-high | capability
## Leads
Resend webhooks (Svix signatures?), DNS records, DPA; qr-scanner/zxing release history; @react-pdf on Workers; uqr/qrcode on Workers; PWA offline patterns.
## Looked for but could not find
Resend DPA, webhook details, SDK compat flag; scanner library release dates; pdf font two-source; jsPDF/pdfmake on Workers; QR gen on Workers; BOM; offline PWA patterns.
