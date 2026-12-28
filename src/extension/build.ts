import { cpSync, readFileSync } from 'node:fs';
import { build, type InlineConfig } from 'vite';

const root = 'src/extension';
const outDir = '../../dist-extension';
const manifest = JSON.parse(readFileSync(`${root}/public/manifest.json`, 'utf8')) as {
  minimum_chrome_version: string;
};
const target = `chrome${manifest.minimum_chrome_version}`;

// The panel, with the engine that it starts, and the question about the photo.
await build({
  root,
  configFile: false,
  // The extension has no address of its own until it is installed.
  base: './',
  worker: { format: 'es' },
  build: {
    outDir,
    emptyOutDir: true,
    target,
    modulePreload: { polyfill: false },
    rolldownOptions: { input: [`${root}/panel.html`, `${root}/question.html`] },
  },
});

// Chrome runs these as they are, without anything that they could import: each one is a file closed on itself.
const alone = (name: string): InlineConfig => ({
  root,
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    target,
    rolldownOptions: {
      input: `${root}/${name}.ts`,
      output: { format: 'iife', entryFileNames: '[name].js' },
    },
  },
});
for (const name of ['page', 'bridge', 'background']) await build(alone(name));

// The models and what runs them are the work of others, here too.
for (const name of ['licenses.txt', 'licenses-onnxruntime.txt']) {
  cpSync(`src/site/public/${name}`, `dist-extension/${name}`);
}
