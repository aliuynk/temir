import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the edge worker runs on :8787 (`pnpm dev` starts both).
const edge = process.env.TEMIR_EDGE_URL ?? 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: edge, ws: true },
      '/p': edge,
      '/mcp': edge,
      '/.well-known': edge,
    },
  },
  build: { target: 'es2022', sourcemap: false },
});
