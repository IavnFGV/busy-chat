import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// Имена файлов постоянные: в git видно, что изменилось, а свежесть браузер переспрашивает у router.
export default defineConfig({
  plugins: [svelte()],
  server: { fs: { allow: ['../..'] } },   // рисунок и движения – из brand/
  build: {
    modulePreload: false,
    assetsInlineLimit: 0,
    rollupOptions: { output: { entryFileNames: 'app.js', chunkFileNames: '[name].js', assetFileNames: 'app[extname]' } },
  },
});
