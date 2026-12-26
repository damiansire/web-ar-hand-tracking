import { expect, test } from '@playwright/test';
import { TEXTS } from '../src/site/texts';

for (const language of ['en', 'es'] as const) {
  test.describe(language, () => {
    test.use({ locale: language });

    test('says what is coming, fits the screen and asks nothing from other sites', async ({
      page,
      baseURL,
    }) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      // The page promises that nothing leaves the computer. Both listeners go before opening it, so that
      // nothing it asks while it loads is missed.
      page.on('request', (request) => {
        const { protocol, origin } = new URL(request.url());
        if (protocol !== 'data:' && origin !== new URL(baseURL ?? '').origin) {
          problems.push(`asked ${request.url()}`);
        }
      });
      page.on('websocket', (socket) => problems.push(`opened ${socket.url()}`));

      await page.goto('./');

      const texts = TEXTS[language];
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page).toHaveTitle(texts.tab);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts.title);
      await expect(page.getByRole('listitem')).toHaveText([...texts.ways]);
      for (const line of [texts.status, texts.lead, texts.next, texts.privacy, texts.repository]) {
        await expect(page.getByText(line)).toBeVisible();
      }
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways).toBe(0);
      expect(problems).toEqual([]);
    });
  });
}
