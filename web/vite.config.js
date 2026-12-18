import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const root = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export default defineConfig({
  root: 'web',
  plugins: [svelte()],
  define: { __REPLENS_VERSION__: JSON.stringify(version) },
  build: { outDir: '../dist/web', emptyOutDir: true },
  // Task 9 imports ../shared/*.js from outside the Vite root.
  server: { fs: { allow: [root] }, proxy: { '/api': 'http://127.0.0.1:4318' } },
});
