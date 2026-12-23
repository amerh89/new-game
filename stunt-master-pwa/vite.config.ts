import { defineConfig } from 'vite';

// Railway serves this folder as a static site from its root, so base must stay '/'.
// server.host is left at its localhost default on purpose (see README for iPhone LAN testing).
export default defineConfig({
  base: '/',
  build: {
    target: 'es2022',
    // Three.js is one large chunk by nature; it is cached forever by its hashed name.
    chunkSizeWarningLimit: 900,
    assetsInlineLimit: 0,
  },
});
