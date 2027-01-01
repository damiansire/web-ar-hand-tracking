import { expect, test } from '@playwright/test';
import { TEXTS } from '../src/site/texts';
import { WAYS } from '../src/ways/way';
import { watchProblems } from './problems';

for (const language of ['en', 'es'] as const) {
  test.describe(language, () => {
    test.use({ locale: language });

    test('says what it is, fits the screen and asks nothing from other sites', async ({
      page,
      baseURL,
    }) => {
      const problems = watchProblems(page, baseURL);
      await page.goto('./');

      const texts = TEXTS[language];
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page).toHaveTitle(texts.tab);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts.title);
      await expect(page.getByRole('listitem')).toHaveText([...texts.how]);
      const ways = page.getByRole('group', { name: texts.waysTitle });
      await expect(ways.getByRole('radio')).toHaveCount(WAYS.length);
      await expect(ways.getByRole('radio', { name: texts.ways.smoke })).toBeChecked();
      await expect(page.getByRole('img', { name: texts.drawing })).toBeVisible();
      await expect(page.getByRole('button')).toHaveText([texts.previewVanish, texts.start]);
      for (const line of [texts.status, texts.lead, texts.privacy, texts.repository]) {
        await expect(page.getByText(line)).toBeVisible();
      }
      await page.getByText(texts.ways.fire, { exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-way', 'fire');
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways).toBe(0);
      expect(problems).toEqual([]);
    });
  });
}

test('gives the licenses of what it uses from others', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: TEXTS.en.licenses }).click();
  for (const owner of [
    'KazuhitoTakahashi',
    'University of Washington',
    'Shiqi Yu',
    'Microsoft Corporation',
  ]) {
    await expect(page.getByText(owner)).toBeVisible();
  }
  const others = await page.goto('./licenses-onnxruntime.txt');
  expect(await others?.text()).toContain('protobuf');
});
