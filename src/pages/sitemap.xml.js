// sitemap.xml, built from the shared route list: every indexable page, at its
// production URL (aliases and booking-flow pages are left out).
import { sitemapRoutes, canonicalUrl } from '../config/routes';

export function GET() {
  const urls = sitemapRoutes
    .map((route) => `  <url><loc>${canonicalUrl(route)}</loc></url>`)
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
