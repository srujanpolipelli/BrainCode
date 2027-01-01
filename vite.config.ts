import { defineConfig } from 'vite';

// Relative base so the built site works from any folder, a USB stick, or file hosting.
export default defineConfig({
  base: './',
  build: { target: 'es2020', sourcemap: false },
});
