import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src/site',
  // The page lives under the name of the repository, which can change, and here at the root.
  base: './',
  build: { outDir: '../../dist', emptyOutDir: true },
  test: { root: '.', include: ['src/**/*.test.ts'] },
});
