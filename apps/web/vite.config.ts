import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// In development the browser talks to Vite only; /api is proxied to the Express server,
// so there is no CORS to configure (nginx does the same job in the Docker setup).
const apiProxy = {
  '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000' },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        // Vendor code changes rarely: separate chunks stay cached across app deploys.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|scheduler)\//.test(id)) return 'react';
          if (/node_modules\/(@tanstack|react-hook-form|@hookform|zod)\//.test(id)) return 'data';
          return 'vendor';
        },
      },
      onwarn(warning, warn) {
        // Zod ships /*#__PURE__*/ comments in positions Rollup ignores; harmless noise.
        if (warning.code === 'INVALID_ANNOTATION') return;
        warn(warning);
      },
    },
  },
  // The app is always at http://localhost:8080, in dev mode and in Docker (run one at a time).
  server: { port: 8080, strictPort: true, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Node 25+ ships an experimental global localStorage that warns under jsdom; jsdom provides its own.
    execArgv: ['--no-experimental-webstorage'],
  },
});
