import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function fluxHubProxyPlugin(): Plugin {
  return {
    name: 'fluxhub-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', async (req, res) => {
        try {
          if (req.method === 'OPTIONS') {
            res.statusCode = 204;
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PROPFIND,OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', '*');
            res.end();
            return;
          }

          const reqUrl = new URL(req.url || '', 'http://localhost');
          const targetUrl = reqUrl.searchParams.get('url');
          if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing or invalid url parameter' }));
            return;
          }

          const forwardHeaders: Record<string, string> = {
            'User-Agent': 'FluxHub-Web/0.1.0',
          };
          const passHeaders = ['accept', 'content-type', 'authorization', 'x-emby-token', 'x-emby-authorization', 'depth'];
          for (const key of passHeaders) {
            const val = req.headers[key];
            if (typeof val === 'string' && val.length > 0) {
              forwardHeaders[key] = val;
            }
          }

          let bodyBuffer: Buffer | undefined;
          if (req.method && !['GET', 'HEAD'].includes(req.method.toUpperCase())) {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            if (chunks.length > 0) {
              bodyBuffer = Buffer.concat(chunks);
            }
          }

          const upstream = await fetch(targetUrl, {
            method: req.method || 'GET',
            headers: forwardHeaders,
            body: bodyBuffer ? new Uint8Array(bodyBuffer) : undefined,
            redirect: 'follow',
          });

          res.statusCode = upstream.status;
          res.setHeader('Access-Control-Allow-Origin', '*');
          const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
          res.setHeader('Content-Type', contentType);

          if (
            contentType.includes('mpegurl') ||
            targetUrl.toLowerCase().includes('.m3u8')
          ) {
            const text = await upstream.text();
            const base = new URL(upstream.url || targetUrl);
            const rewritten = text
              .split(/\r?\n/)
              .map((line) => {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) return line;
                try {
                  const resolved = new URL(trimmed, base).toString();
                  return `/api/proxy?url=${encodeURIComponent(resolved)}`;
                } catch {
                  return line;
                }
              })
              .join('\n');
            res.end(rewritten);
            return;
          }

          const arrayBuf = await upstream.arrayBuffer();
          res.end(Buffer.from(arrayBuf));
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Proxy request failed' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), fluxHubProxyPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
