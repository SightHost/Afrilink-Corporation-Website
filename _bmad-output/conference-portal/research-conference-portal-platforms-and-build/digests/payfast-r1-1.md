# PayFast — round 1 digest (accessed 2026-12-08)
## Findings
- Onsite Payments embeds payment engine on merchant page; custom integration only | https://payfast.io/features/on-site-payments/ | PayFast | undated | high | capability
- Onsite supports cards, Instant EFT, Masterpass only; SnapScan/Zapper/Mobicred/Capitec Pay need redirect flow | same | undated (possibly stale) | medium | capability
- Onsite: engine.js + server-generated uuid + window.payfast_do_onsite_payment | https://github.com/Payfast/payfast-php-sdk | PayFast | undated | high | capability
- Onsite not available in sandbox ("Sorry but Onsite is not available in Sandbox mode") | payfast-php-sdk | high | limit
- 18+ payment methods | https://payfast.io/ (snippet) | medium | capability
- Rebranded "Payfast by Network" (Network International) | https://payfast.io/?p=29627 (snippet) | medium | process
- ITN hosts: www.payfast.co.za, sandbox.payfast.co.za, w1w.payfast.co.za, w2w.payfast.co.za; check by resolving hostnames | https://dj-payfast.readthedocs.io/en/latest/webhooks.html (snippet) | third-party | medium | capability
- PayFast WooCommerce extension v1.7.7 resolves published hostnames for IP check; signature and data checks separate | https://woocommerce.com/document/payfast-source-ip-validation-filter/ | WooCommerce | ©2026 | high | process
- Fixed IP ranges 197.97.145.144/28, 41.74.179.192/27, sandbox 144.126.193.139 | third-party snippet | low | capability
- Validate postback: POST to https://www.payfast.co.za/eng/query/validate (sandbox host equivalent); accept "VALID" | dj-payfast + snippet | medium | process
- Notify URL must return 200; ITN errors from missing 200 or failed security check; proxies cause "bad source IP" | https://payfast.kayako.com/article/321-what-causes-the-itn-security-check-errors (snippet; 402 on fetch) | PayFast support | medium | process
- 200 within 10 s or retry | dj-payfast | low | limit
- Refunds API exists: refunds->fetch(id), refunds->create(id,{amount,reason,acc_type}) | payfast-php-sdk | high (exists) / low (bank-details inference) | capability
- Refunds testMode defaults false in SDK — sandbox refunds maybe unsupported | payfast-php-sdk | low | limit
- Refunds API at https://api.payfast.co.za GET/POST /refunds/{id}, merchant-id header | https://apis.io/apis/payfast/payfast-refunds-api/ (snippet) | aggregator | medium | capability
- Dashboard refunds: full/partial with reason; refundable: card, Instant EFT, store cards, MoreTyme, SnapScan, Zapper (not Mobicred, Capitec Pay) | https://payfast.io/?p=1643 | PayFast | undated | high | process
- Refunds paid from PayFast wallet balance; split payments full only | https://payfast.kayako.com/article/55-how-do-i-refund-a-payment (snippet) | medium | limit
- Other APIs: transaction history, card transaction query, subscriptions/ad-hoc, ping | payfast-php-sdk | high | capability
- Fees excl VAT: Card 3.2% + R2.00; Instant EFT 2.0% (min R2); Capitec Pay 2.0% (min R2); Apple/Google/Samsung Pay 3.2% + R2; SnapScan 3.5% + R2; Zapper 3.2% + R2; Mobicred 3.2%; Payflex 5.45% + R5; others | https://payfast.io/fees/ | PayFast | ©2026 | high (single source) | pricing
- Standard payout R8.70 excl VAT; immediate payout 0.8% (min R14) | payfast.io/fees | high | pricing
- Refund fee R2.00 excl VAT | payfast.io/fees ; payfast.io/?p=1643 | high | pricing
- No monthly/setup fee listed; custom pricing over R50k/month | payfast.io/fees | medium | pricing
- Company verification (FICA): CIPC registration, proof of address ≤3 months, bank confirmation | https://payfast.io/faq/ ; kayako article 26 (snippets) | medium | process
- Verification ~2 business days; reviews report weeks | payfast.io blog snippet; Trustpilot | medium | process
## Leads
developers.payfast.co.za is JS-rendered (signature rules, API headers, ?testing=true, sandbox creds unverified); DoH from Workers for ITN host check; event-merchant rules (ask PayFast).
## Looked for but could not find
ITN retry schedule; primary IP list; second source for fees; payout timing; sandbox refund support; refund time limits; ticketing-merchant rules; VAT rate on fees.
