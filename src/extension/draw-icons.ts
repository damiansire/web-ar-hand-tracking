// Draws the icons of the extension from our own drawing of the seal. Only for when it changes: node src/extension/draw-icons.ts
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = 'src/extension/public/icons';

/** In the small ones there is only place for the fingers, so less of the drawing is seen, and larger. */
const ICONS = [
  { size: 16, box: '110 26 140 140' },
  { size: 32, box: '85 18 190 190' },
  { size: 48, box: '55 14 250 250' },
  // The store wants nothing in the 16 pixels of each side of this one.
  { size: 128, box: '30 14 300 300', margin: 16 },
];

const drawing = readFileSync('src/seal/seal.svg', 'utf8');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const { size, box, margin = 0 } of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const side = size - 2 * margin;
  await page.setContent(`
    <style>
      body { margin: 0; background: none }
      div {
        width: ${String(side)}px; height: ${String(side)}px; margin: ${String(margin)}px; overflow: hidden;
        border-radius: 22%; background: linear-gradient(#3fa7a0, #17585f);
      }
      svg { display: block; width: 100%; height: 100% }
    </style>
    <div>${drawing.replace(/viewBox="[^"]*"/, `viewBox="${box}"`)}</div>`);
  await page.screenshot({ path: `${OUT}/${String(size)}.png`, omitBackground: true });
  await page.close();
}
await browser.close();
