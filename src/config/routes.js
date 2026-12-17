// Every URL the site prerenders, with the search and sharing metadata for it.
// Used by src/pages/[...route].astro (page <head>), sitemap.xml and robots.txt.
//   title:       page name, shown as "<title> | Afrilink Corporation"
//   description: meta and social description (aim for 120–160 characters)
//   canonical:   for an alias URL, the route that holds the same page
//   noindex:     keep the page out of search results and the sitemap
import { investmentsData } from '../data/investmentsData';

// Search engines should treat the production domain as the original, even when
// the same build is served from GitHub Pages.
export const CANONICAL_ORIGIN = 'https://afrilinkcorp.co.za';

export const routeMeta = {
  '': {
    title: null,
    description: 'Afrilink Corporation is a South African investment holding company in mining, infrastructure, digital engineering and human capital across Southern Africa.',
  },
  'about': {
    title: 'About Afrilink',
    description: 'Afrilink Corporation’s story, values, track record and strategic alliances: a South African investment holding company led by Dr Molefe Mokgatle.',
  },
  'about/overview': { canonical: 'about' },
  'about/ceo': {
    title: 'Dr Molefe Mokgatle, Chairman & CEO',
    description: 'The executive biography of Dr Molefe M.D. Mokgatle, founder, Chairman and CEO of Afrilink Corporation: media, telecommunications, diplomacy and investment.',
  },
  'about/gallery': {
    title: 'Corporate Gallery',
    description: 'Photographs from Afrilink Corporation’s operations, events and partnerships across South Africa and the region.',
  },
  'governance': {
    title: 'Governance & Compliance',
    description: 'Afrilink Corporation’s governance: King IV alignment, B-BBEE Level 1 status, CIPC and SARS compliance, COIDA good standing, board and group structure.',
  },
  'governance/overview': { canonical: 'governance' },
  'governance/bbee': {
    title: 'B-BBEE Level 1 Compliance',
    description: 'Afrilink Corporation is a B-BBEE Level 1 contributor with 100% black ownership and 135% procurement recognition.',
  },
  'governance/compliance': {
    title: 'Statutory Compliance (CIPC & SARS)',
    description: 'Afrilink Corporation’s statutory record: CIPC registration 2018/440447/07, active annual returns, SARS tax compliance and a registered POPIA Information Officer.',
  },
  'governance/cipc': { canonical: 'governance/compliance' },
  'governance/good-standing': {
    title: 'Letter of Good Standing (COIDA)',
    description: 'Afrilink Corporation’s Compensation Fund (COIDA) letter of good standing, issued by the Department of Employment and Labour.',
  },
  'governance/labour': { canonical: 'governance/good-standing' },
  'investments': {
    title: 'Holdings & Investments',
    description: 'Afrilink Corporation’s holdings in mining, infrastructure and civils, grid security, digital engineering, human capital and strategic ventures across Southern Africa.',
  },
  'investments/mining': {
    title: 'Mining & Commodities',
    description: 'Afrilink’s mining interests: chrome, iron, vanadium and titanium tenure in South Africa, and gold, diamond and manganese prospecting rights in Botswana.',
  },
  'investments/infrastructure': {
    title: 'Infrastructure & Civils',
    description: 'Afrilink’s infrastructure holdings: civil engineering, water and sanitation delivery, and Smart Protect grid security across Southern Africa.',
  },
  'investments/digital': {
    title: 'Digital Engineering',
    description: 'Strider Digital, Afrilink’s digital engineering holding: UX design, software quality engineering and product talent for Tier-1 enterprises.',
  },
  'investments/human-capital': {
    title: 'Human Capital Academy',
    description: 'Mahlori Group, Afrilink’s community-rooted training and human capital development academy in Daveyton, Gauteng.',
  },
  'investments/strategic': {
    title: 'Strategic Ventures',
    description: 'Afrilink’s strategic ventures: enterprise software and technology ventures for African businesses.',
  },
  'events': {
    title: 'Events',
    description: 'Upcoming and past Afrilink Corporation events: dates, venues and programmes, with secure online ticket booking.',
  },
  'events/success': { title: 'Booking Confirmation', noindex: true },
  'events/cancelled': { title: 'Payment Cancelled', noindex: true },
  'events/ticket': { title: 'Your Ticket', noindex: true },
  'contact': {
    title: 'Contact Us',
    description: 'Contact Afrilink Corporation at Block F, St Andrews Office Park, Bryanston, Sandton: partnership briefs, investment enquiries and due diligence requests.',
  },
  ...Object.fromEntries(
    investmentsData.map((inv) => [
      `investments/${inv.slug}`,
      { title: inv.name, description: `${inv.name}: ${inv.oneLiner}` },
    ])
  ),
};

// The absolute production URL of a route, following canonical aliases. Pages are
// <route>/index.html, which Cloudflare serves at "/<route>/" (it redirects "/<route>").
export function canonicalUrl(route) {
  const target = routeMeta[route]?.canonical ?? route;
  return `${CANONICAL_ORIGIN}/${target ? `${target}/` : ''}`;
}

// The page metadata for a route; an alias takes its title and description from its target
export function metaFor(route) {
  const own = routeMeta[route] ?? {};
  return own.canonical ? { ...routeMeta[own.canonical], ...own } : own;
}

// Routes that belong in the sitemap: indexable, and not an alias of another route
export const sitemapRoutes = Object.entries(routeMeta)
  .filter(([, meta]) => !meta.noindex && !meta.canonical)
  .map(([route]) => route);
