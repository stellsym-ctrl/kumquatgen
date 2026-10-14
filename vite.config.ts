import { defineConfig } from 'vite';

// One chunk, no code splitting: the whole game is small enough that a second
// request costs more than it saves on a phone over mobile data.
export default defineConfig({
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    rollupOptions: { output: { manualChunks: undefined } },
    reportCompressedSize: true
  }
});
