import { renderSitemapXml } from '../server/service-og.mjs';

export default async function handler(_req, res) {
  try {
    const xml = await renderSitemapXml();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600');
    res.end(xml);
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Unable to generate XML sitemap.');
  }
}
