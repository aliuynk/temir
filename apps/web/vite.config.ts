import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// In development the edge worker runs on :8787 (`pnpm dev` starts both).
const edge = process.env.TEMIR_EDGE_URL ?? 'http://127.0.0.1:8787';

/**
 * Cloudflare Web Analytics (cookie-free) for builds that set TEMIR_ANALYTICS_TOKEN. Off by
 * default, so a self-hosted build never reports to anyone.
 */
function analytics(): Plugin {
  const token = process.env.TEMIR_ANALYTICS_TOKEN?.trim();
  return {
    name: 'temir-analytics',
    transformIndexHtml() {
      if (!token || !/^[0-9a-f]{32}$/.test(token)) return [];
      return [
        {
          tag: 'script',
          attrs: {
            defer: true,
            src: 'https://static.cloudflareinsights.com/beacon.min.js',
            'data-cf-beacon': JSON.stringify({ token }),
          },
          injectTo: 'body',
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), analytics()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: edge, ws: true },
      '/p': edge,
      '/mcp': edge,
      '/v1': edge,
      '/.well-known': edge,
    },
  },
  build: { target: 'es2022', sourcemap: false },
});
