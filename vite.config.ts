import { defineConfig } from 'vite';

// Static build: relative asset paths so dist/ can be served from any folder.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
