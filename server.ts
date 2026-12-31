import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/api.mjs';
import { renderServiceOgHtml, renderSitemapXml } from './server/service-og.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  app.get('/sitemap.xml', async (_req, res, next) => {
    try {
      const xml = await renderSitemapXml();
      res
        .status(200)
        .setHeader('Content-Type', 'application/xml; charset=utf-8')
        .setHeader('Cache-Control', 'public, max-age=3600, must-revalidate')
        .send(xml);
    } catch (err) {
      next(err);
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.get(['/services/:slug', '/cyber-services/:slug'], async (req, res, next) => {
      try {
        const slug = String(req.params.slug || '');
        const kind = req.path.startsWith('/cyber-services/') ? 'cyber' : 'service';
        const templatePath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { status, html } = await renderServiceOgHtml({
          slug,
          kind,
          baseHtmlOverride: transformed,
        });
        res.status(status).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.get(['/services/:slug', '/cyber-services/:slug'], async (req, res, next) => {
      try {
        const slug = String(req.params.slug || '');
        const kind = req.path.startsWith('/cyber-services/') ? 'cyber' : 'service';
        const { status, html } = await renderServiceOgHtml({ slug, kind });
        res
          .status(status)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
          .send(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('/index.html')) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          } else if (
            normalized.includes('/assets/aistudio/') ||
            normalized.includes('/src/assets/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
          } else if (
            normalized.includes('/assets/') &&
            /\.(js|css|woff2?|svg|png|jpe?g|webp)$/i.test(normalized)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        const indexHtml = path.join(distDir, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          res.sendFile(indexHtml);
          return;
        }
      }
      next();
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Genius Digital server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
