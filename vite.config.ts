import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src/site',
  // The page lives under the name of the repository, not at the root of the domain.
  base: '/web-ar-hand-tracking/',
  build: { outDir: '../../dist', emptyOutDir: true },
  test: { root: '.', include: ['src/**/*.test.ts'] },
});
