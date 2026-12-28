import { expect } from '@playwright/test';
import manifest from '../../src/extension/public/manifest.json' with { type: 'json' };
import { TEXTS } from '../../src/extension/texts';
import { test } from './call';

test.use({ isDrawn: true, locale: 'en' });

const [scripts] = manifest.content_scripts;
for (const site of scripts?.matches ?? []) {
  test.describe(site, () => {
    test.use({ at: site.replace('*', 'a-call') });

    test('the camera goes through the extension, and the panel is there', async ({ call }) => {
      await call.evaluate(async () => {
        window.call = await window.join();
      });
      await expect(call.frameLocator('iframe').getByText(TEXTS.en.first)).toBeVisible();
    });
  });
}
