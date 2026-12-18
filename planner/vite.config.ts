import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Middleware local (dev & preview) pour contourner CORS et supporter webcal://
function icsProxyMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (!req.url?.startsWith('/planner-api/ics-proxy')) {
    next();
    return;
  }

  const parsedReq = new URL(req.url, 'http://localhost');
  const rawTarget = parsedReq.searchParams.get('url');
  if (!rawTarget) {
    res.statusCode = 400;
    res.end('Paramètre url manquant');
    return;
  }

  const normalizedUrl = rawTarget.trim().replace(/^webcal:\/\//i, 'https://');
  let targetUrl: URL;
  try {
    targetUrl = new URL(normalizedUrl);
    if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
      res.statusCode = 400;
      res.end('Protocole non supporté');
      return;
    }
  } catch {
    res.statusCode = 400;
    res.end('URL invalide');
    return;
  }

  fetch(targetUrl.toString(), {
    headers: {
      'User-Agent': 'PlannerOS/1.0 CalendarSync',
      'Accept': 'text/calendar, text/plain, */*',
    },
  })
    .then(async (upstream) => {
      if (!upstream.ok) {
        res.statusCode = upstream.status;
        res.end(`Erreur distante: ${upstream.statusText}`);
        return;
      }
      const body = await upstream.text();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
    })
    .catch((err: unknown) => {
      res.statusCode = 502;
      res.end(err instanceof Error ? err.message : 'Erreur proxy calendrier');
    });
}

function icsProxyPlugin(): Plugin {
  return {
    name: 'ics-proxy-plugin',
    configureServer(server) {
      server.middlewares.use(icsProxyMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(icsProxyMiddleware);
    },
  };
}

// Version bureau : servie par le Cockpit sous /planner/, construite dans ../public/planner (sans service worker)
export default defineConfig({
  base: '/planner/',
  build: { outDir: '../public/planner', emptyOutDir: true },
  plugins: [
    react(),
    tailwindcss(),
    icsProxyPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
