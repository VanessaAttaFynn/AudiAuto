import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // lets the built site work from any folder, including GitHub Pages
  server: { open: true }, // opens the browser when you run "npm run dev"
  preview: { open: true },
  build: { chunkSizeWarningLimit: 1000 }, // Three.js is a big library, so this is expected
});
