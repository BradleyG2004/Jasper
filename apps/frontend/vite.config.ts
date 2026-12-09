import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin calls in dev: no CORS needed on the API.
    // 127.0.0.1, not localhost: the API listens on IPv4 loopback only, and Node may
    // resolve localhost to ::1.
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
