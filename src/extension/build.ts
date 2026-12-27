import { build } from 'vite';

const root = 'src/extension';

// What runs inside the page of the call cannot import anything there, so it is one file, closed on itself.
await build({
  root,
  configFile: false,
  build: {
    outDir: '../../dist-extension',
    emptyOutDir: true,
    rolldownOptions: {
      input: `${root}/page.ts`,
      output: { format: 'iife', entryFileNames: '[name].js' },
    },
  },
});
