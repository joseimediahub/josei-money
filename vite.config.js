import { defineConfig } from 'vite';
// base './' so the built app works from any folder, e.g. https://<you>.github.io/josei-money/
export default defineConfig({ base: './', build: { outDir: 'dist' } });
