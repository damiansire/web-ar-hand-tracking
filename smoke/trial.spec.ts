import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { TEXTS } from '../src/site/texts';
import { watchProblems } from './problems';

const texts = TEXTS.en;
const drawing = readFileSync(new URL('../src/site/seal.svg', import.meta.url), 'utf8');

declare global {
  interface Window {
    /** Whether the person in front of the fake camera is doing the seal. */
    doesSeal: boolean;
    /** Every camera the page got. */
    cameras: MediaStream[];
  }
}

/** A camera that sees a drawn person: a picture of a real one never goes in the repository. */
async function fakeCamera(page: Page): Promise<void> {
  await page.addInitScript(
    (hands) => {
      window.doesSeal = false;
      window.cameras = [];
      const seal = new Image();
      seal.src = `data:image/svg+xml,${encodeURIComponent(hands)}`;
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const pencil = canvas.getContext('2d');
      if (!pencil) throw new Error('No canvas');
      const draw = () => {
        pencil.fillStyle = '#6d7788';
        pencil.fillRect(0, 0, 1280, 720);
        pencil.fillStyle = '#e9b48f';
        pencil.beginPath();
        pencil.ellipse(640, 90, 190, 200, 0, 0, 7);
        pencil.fill();
        pencil.fillStyle = '#46567c';
        pencil.beginPath();
        pencil.roundRect(260, 240, 760, 600, 160);
        pencil.fill();
        if (window.doesSeal) pencil.drawImage(seal, 390, 230, 500, 458);
      };
      draw();
      setInterval(draw, 50);
      navigator.mediaDevices.getUserMedia = () => {
        const camera = canvas.captureStream(20);
        window.cameras.push(camera);
        return Promise.resolve(camera);
      };
    },
    drawing.replace('<svg ', '<svg width="500" height="458" '),
  );
}

const doSeal = (page: Page, does: boolean) =>
  page.evaluate((now) => {
    window.doesSeal = now;
  }, does);

const start = (page: Page) => page.getByRole('button', { name: texts.start }).click();

/** After a trial no camera keeps its light on, and no worker keeps the model open. */
async function expectAllOff(page: Page, cameras = 1): Promise<void> {
  const tracks = await page.evaluate(() =>
    window.cameras.flatMap((camera) => camera.getTracks().map((track) => track.readyState)),
  );
  expect(tracks).toEqual(Array.from({ length: cameras }, () => 'ended'));
  await expect.poll(() => page.workers().length).toBe(0);
}

test.use({ locale: 'en' });

test('reads the seal three times, and only when somebody does it', async ({ page, baseURL }) => {
  test.slow();
  const problems = watchProblems(page, baseURL);
  await fakeCamera(page);
  await page.goto('./');
  await start(page);

  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2_000);
  await expect(page.getByText(texts.count(0, 3))).toBeVisible();

  for (const outs of [1, 2]) {
    await doSeal(page, true);
    await expect(page.getByText(texts.count(outs, 3))).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(texts.out)).toBeVisible();
    // Still held: it does not count again until the hands go down.
    await page.waitForTimeout(1_500);
    await expect(page.getByText(texts.count(outs, 3))).toBeVisible();
    await doSeal(page, false);
    await page.waitForTimeout(1_000);
  }
  await doSeal(page, true);
  await expect(page.getByRole('heading', { name: texts.allOut })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('it worked 3 of 3 times')).toBeVisible();
  await expectAllOff(page);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: texts.copy }).click();
  await expect(page.getByRole('button', { name: texts.copied })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('3 of 3 times');
  expect(problems).toEqual([]);
});

test('whoever cannot do it also gets a result, which fits on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await fakeCamera(page);
  await page.goto('./');
  await start(page);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 30_000 });
  const giveUp = page.getByRole('button', { name: texts.giveUp });
  await giveUp.scrollIntoViewIfNeeded();
  await expect(giveUp).toBeInViewport({ ratio: 1 });
  await giveUp.click();

  await expect(page.getByText('it worked 0 of 3 times')).toBeVisible();
  await expectAllOff(page);
  const again = page.getByRole('button', { name: texts.again });
  await again.scrollIntoViewIfNeeded();
  await expect(again).toBeInViewport({ ratio: 1 });
  const drawing = await page.getByRole('img', { name: texts.drawing }).boundingBox();
  const headline = await page.getByRole('heading', { name: texts.notOut }).boundingBox();
  if (!drawing || !headline) throw new Error('Something of the end is not there');
  expect(headline.y).toBeGreaterThanOrEqual(drawing.y + drawing.height);
});

test('does not count while nobody can see the page', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await start(page);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 30_000 });
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
    }, hidden);
  await hide(true);
  await doSeal(page, true);
  await page.waitForTimeout(2_500);
  await expect(page.getByText(texts.count(0, 3))).toBeVisible();
  await hide(false);
  await expect(page.getByText(texts.count(1, 3))).toBeVisible({ timeout: 10_000 });
});

test('can be ended while the model arrives, and started again', async ({ page }) => {
  await fakeCamera(page);
  await page.route('**/*.onnx', () => undefined);
  await page.goto('./');
  await start(page);
  for (const cameras of [1, 2]) {
    await expect(page.getByText(texts.loading)).toBeVisible();
    // The person sees that the camera is on, and the keyboard is already where it can be ended.
    await expect(page.locator('video')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: texts.giveUp })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Nothing was read')).toBeVisible();
    await expectAllOff(page, cameras);
    await page.getByRole('button', { name: texts.again }).click();
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('says so when the camera is unplugged', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await start(page);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    for (const track of window.cameras.flatMap((camera) => camera.getTracks())) {
      track.stop();
      // Only a real camera says it by itself.
      track.dispatchEvent(new Event('ended'));
    }
  });
  await expect(page.getByText(texts.problems.unplugged)).toBeVisible();
  await expect(page.getByRole('button', { name: texts.copy })).toBeVisible();
  await expect(page.getByRole('button', { name: texts.again })).toBeFocused();
  await expectAllOff(page);
});

test('says what to do when the camera is not allowed', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'));
  });
  await page.goto('./');
  await start(page);
  await expect(page.getByText(texts.problems.blocked)).toBeVisible();
  await expect(page.getByRole('button', { name: texts.again })).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
});

test('says so when the model does not arrive', async ({ page }) => {
  await fakeCamera(page);
  await page.route('**/*.onnx', (route) => route.abort());
  await page.goto('./');
  await start(page);
  await expect(page.getByText(texts.problems.reader)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Error: ')).toBeVisible();
  await expectAllOff(page);
});
