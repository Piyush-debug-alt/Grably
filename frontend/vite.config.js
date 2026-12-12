import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const backend = process.env.GRABLY_BACKEND_URL || 'http://127.0.0.1:3000';
const proxy = { '/api': backend, '/media': backend, '/socket.io': { target: backend, ws: true } };

export default defineConfig({
  plugins: [tailwindcss()],
  esbuild: { jsx: 'automatic' },
  build: {
    rollupOptions: { output: { manualChunks: { leaflet: ['leaflet'] } } },
  },
  server: { host: '127.0.0.1', strictPort: true, proxy },
  preview: { host: '127.0.0.1', proxy },
});
