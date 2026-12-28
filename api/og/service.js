import { renderServiceOgHtml } from '../../server/service-og.mjs';

export default async function handler(req, res) {
  const rawSlug = typeof req.query?.slug === 'string' ? req.query.slug : '';
  const kind = req.query?.type === 'cyber' ? 'cyber' : 'service';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const reqOrigin = host ? `${proto}://${host}` : '';

  try {
    const { status, html } = await renderServiceOgHtml({ slug: rawSlug, kind, reqOrigin });
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    res.end(html);
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Unable to render service metadata.');
  }
}
