import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  publicDir: 'public',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  server: { port: 5173, proxy: { '/api': process.env.REFEREE_URL ?? 'http://localhost:8788' } },
  preview: { port: 4173, proxy: { '/api': process.env.REFEREE_URL ?? 'http://localhost:8788' } },
});
