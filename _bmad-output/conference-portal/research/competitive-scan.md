---
title: "Competitive scan: conference and ticketing platforms"
created: "2026-12-08"
status: input
updated: "2026-12-14"
---
# Competitive scan: conference and ticketing platforms

Desk research gathered on 2026-12-08 as input to the [Conference Portal PRD](../prd-conference-portal/prd-conference-portal.md). Most fee figures come from vendor pages found through search. Some official pages could not be fetched. Check every price before using it in a budget. **[unverified]** marks a figure that is single-source, comes from a competitor or reseller, or conflicts with another source.

## Comparison

| Product | Segment | Standout features | SA payments / ZAR | Pricing model |
|---|---|---|---|---|
| Quicket (owned by Ticketmaster since 2024) | SA general ticketing, including conferences | Custom buyer questions, real-time reports, SMS to attendees, guest lists. EFT orders get an invoice with the company name and VAT number. | Yes. ZAR, PayFast, EFT | About 4.9% ex VAT per ticket. Payout 2–3 business days after the event. |
| Howler | SA festivals and large events | RFID cashless payments, zoned access control with APIs, spend analytics | Yes. ZAR | No public fee schedule. A 10% holdback is reported **[unverified]**. |
| Webtickets | SA retail and general ticketing | Retail and online distribution | Yes. ZAR | 3.5% per ticket **[unverified]** |
| Mining Indaba | African investment conference | App "powered by Grip": AI matchmaking, delegate list, meeting booking. Only fully paid delegates get access. | Not disclosed | n/a (this is an organiser's setup, not a product for sale) |
| Africa Energy Forum | African investment conference | Own networking app with agenda and meeting arrangement | Not disclosed | n/a (this is an organiser's setup, not a product for sale) |
| Tito | Developer and independent conferences | Clean ticketing, QR check-in apps, wallet passes | Stripe or PayPal only, no PayFast | 3% per ticket, capped at €25, plus gateway fees **[unverified]** |
| pretix | Conferences; can be self-hosted (open source) | Highly extensible (Django) | No PayFast plugin found | Hosted: 2.5%, capped at €15. The community edition is free. |
| Eventbrite | Mass-market | Discovery marketplace | ZAR rate not found | Fees vary by country **[unverified]** |
| Cvent | Enterprise | Full suite: registration, app, badges, lead retrieval | Not confirmed | Quote only. About $19.5k–$79k a year is reported **[third-party]**. |
| Bizzabo | Enterprise B2B | Event marketing and attendee experience | Not confirmed | From $499 per user per month, with a minimum of 3 users |
| Whova | Mid-market conferences | Agenda app, networking, QR badges, lead retrieval | Not confirmed | About $500–1,000+ per event plus 3% + $0.99 per ticket **[third-party]** |
| Swapcard, Brella, Grip | Networking-heavy B2B events | AI matchmaking, meeting scheduling, exhibitor lead capture | Not confirmed | Quote-based |
| Accelevents | Mid-market | Kiosk self check-in and badge printing included | Not confirmed | $7,500 per event (up to 500 registrants) or $13,500 a year |

## Table stakes

- Ticket types, early-bird pricing, promo codes and custom registration questions.
- QR e-tickets, plus a scanner app that works offline.
- Attendee export and real-time sales reports.
- An organiser dashboard and attendee messaging.
- VAT invoices for company purchases.
- Refunds and ticket transfers.
- Agenda and speaker pages.
- Badge printing at check-in (mid-market and above).

## Differentiators for an annual African investment conference

- **Investor–company matchmaking and meeting booking.** This is the defining feature for Mining Indaba (through Grip) and Africa Energy Forum.
- **Corporate procurement flow.** A company buys for many delegates, gets a pro-forma invoice, pays by EFT, receives a VAT invoice and names its delegates later.
- **Tiered passes with zone or session access.** For example delegate, VIP, investor, media and sponsor passes.
- **Sponsor and exhibitor packages** with lead retrieval and post-event reports.
- **A delegate CRM that lasts across years.** It holds consent records, pre-fills details for returning delegates and is used to invite them to the next event.
- **An archive of past events** on the corporate site: agendas, speakers, photos and decks.
- **Local payment options:** card, Instant EFT and SnapScan through PayFast, plus manual EFT reconciliation.
- **B-BBEE and supplier documents for corporate buyers.** This need is **[unverified]**. Confirm it with finance.

## Build decision

**Decided:** Afrilink builds its own portal on its existing stack (see the [implementation plan](../Afrilink-Conference-Portal-Implementation-Plan.pdf)). The portal charges delegates no booking fee and no platform percentage. Delegates pay only the ticket price.

**What building gains:**
- No platform commission or booking fee. Only PayFast's payment fees apply: about 3.2% + R2 for card and 2% for Instant EFT, before VAT. Afrilink absorbs these into the ticket price (decided 2026-12-14).
- Afrilink fully owns the delegate data and the consent records.
- Money arrives directly. There is no holdback and no wait until after the event for a payout.
- Corporate invoicing can be designed around this event.
- One brand experience, including the archive.

**Pitfalls:**
- Matchmaking, offline check-in and badge printing are hard to build well. A common hybrid is to own registration and payments and license a networking app for the flagship event.
- POPIA:
  - Each SaaS operator needs a section 21 contract.
  - Holding data offshore (in the Supabase EU/UK region) brings in the section 72 cross-border conditions.
  - Re-using delegate data for future events needs consent or another lawful basis, plus an opt-out.
- Running the platform yourself also means:
  - reconciling refunds and chargebacks
  - VAT-compliant invoice numbering (15% VAT)
  - peak load on the day registration opens
  - a scanner that still works with no connection

## Sources

- Quicket: https://quicket.co.za/conferences ; https://blog.quicket.com/2019/03/06/pricing-updates-from-quicket ; https://help.quicket.com/portal/en/kb/articles/how-to-get-an-invoice-for-a-ticket-purchase-17-5-2017 ; https://payfast.io/integration/shopping-carts/quicket/ ; https://www.livenationentertainment.com/2024/07/ticketmaster-expands-presence-in-africa-with-acquisition-of-quicket
- Howler: https://organisers.howler.co.za/features/access_control ; https://www.ticketfairy.com/compare/ticketing/ticket-fairy-vs-howler
- Webtickets: https://www.ticketfairy.com/compare/ticketing/ticket-fairy-vs-webtickets
- PayFast fees: https://payfast.io/fees ; https://payfast.io/solutions/event-ticketing/
- Mining Indaba: https://miningindaba.com/business-matchmaking-programme ; https://www.miningindaba.com/Page/mining-indaba-app
- Africa Energy Forum: https://energy-news-network.com/?p=5939
- Tito: https://help.tito.io/en/articles/2011311-what-different-pricing-plans-do-you-have ; https://intercom.help/tito/en/articles/2006183-check-ins
- pretix: https://pretix.eu/about/en/pricing
- Eventbrite: https://www.eventbrite.co.uk/help/en-gb/articles/755615/
- Cvent, Bizzabo, Whova, Swapcard: https://inevent.com/blog/tech-and-trends/cvent-pricing-guide.html ; https://resources.rework.com/tools/events/best-bizzabo-alternatives ; https://whova.com/event-management-software/ ; https://swapcard.com/pricing-plans
- Accelevents: https://accelevents.com/pricing
- POPIA: https://www.michalsons.com/focus-areas/privacy-and-data-protection/transfers-of-personal-information-outside-south-africa ; https://cms.law/en/zaf/legal-updates/Managing-cross-border-data-transfers
