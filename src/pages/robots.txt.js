// robots.txt: allow crawling of the pages, not the events API, and point to the sitemap
import { CANONICAL_ORIGIN } from '../config/routes';

export function GET() {
  const body = `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
