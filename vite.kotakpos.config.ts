import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Kotak Pos: web standalone, terpisah dari SevnQuest (build, entry, dan hasil build sendiri).
export default defineConfig({
  root: path.resolve(__dirname, 'apps/kotakpos'),
  base: './',
  plugins: [react()],
  build: { outDir: path.resolve(__dirname, 'dist-kotakpos'), emptyOutDir: true },
});
