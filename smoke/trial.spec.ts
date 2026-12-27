import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { TEXTS } from '../src/site/texts';
import { watchProblems } from './problems';

const texts = TEXTS.en;
const drawing = readFileSync(new URL('../src/site/seal.svg', import.meta.url), 'utf8');

/** What the fake camera sees. */
interface Seen {
  person: boolean;
  seal: boolean;
  /** As when a phone goes from lying down to standing up. */
  turned: boolean;
}

declare global {
  interface Window {
    seen: Seen;
    /** Every camera the page got. */
    cameras: MediaStream[];
  }
}

const SKIN = [233, 180, 143];

/** A camera that sees a drawn person in a drawn room: a picture of a real one never goes in the repository. */
async function fakeCamera(page: Page): Promise<void> {
  await page.addInitScript(
    ({ hands, skin }) => {
      window.seen = { person: true, seal: false, turned: false };
      window.cameras = [];
      const seal = new Image();
      seal.src = `data:image/svg+xml,${encodeURIComponent(hands)}`;
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const pencil = canvas.getContext('2d');
      if (!pencil) throw new Error('No canvas');
      const box = (colour: string, x: number, y: number, width: number, height: number) => {
        pencil.fillStyle = colour;
        pencil.fillRect(x, y, width, height);
      };
      const draw = () => {
        const { person, seal: doesSeal, turned } = window.seen;
        if (canvas.width !== (turned ? 720 : 1280)) {
          canvas.width = turned ? 720 : 1280;
          canvas.height = turned ? 1280 : 720;
        }
        pencil.setTransform(1, 0, 0, 1, turned ? -280 : 0, 0);
        box('#8d97a5', 0, 0, 1280, 720);
        box('#dfe8ee', 90, 80, 260, 300);
        for (let shelf = 0; shelf < 4; shelf++) {
          box('#5b4330', 760, 90 + shelf * 140, 460, 16);
          for (let book = 0; book < 11; book++) {
            const height = 70 + ((book * 37 + shelf * 23) % 45);
            const colour = `hsl(${String((book * 67 + shelf * 40) % 360)} 45% 42%)`;
            box(colour, 775 + book * 40, 90 + shelf * 140 - height, 30, height);
          }
        }
        box('#6e3f35', 0, 560, 1280, 160);
        if (!person) return;
        pencil.fillStyle = `rgb(${skin.join(' ')})`;
        pencil.beginPath();
        pencil.ellipse(640, 190, 120, 150, 0, 0, 7);
        pencil.fill();
        pencil.fillStyle = '#46567c';
        pencil.beginPath();
        pencil.roundRect(330, 330, 620, 500, 150);
        pencil.fill();
        if (doesSeal) pencil.drawImage(seal, 415, 270, 450, 412);
      };
      draw();
      setInterval(draw, 50);
      navigator.mediaDevices.getUserMedia = () => {
        const camera = canvas.captureStream(20);
        window.cameras.push(camera);
        return Promise.resolve(camera);
      };
    },
    { hands: drawing.replace('<svg ', '<svg width="500" height="458" '), skin: SKIN },
  );
}

const see = (page: Page, seen: Partial<Seen>) =>
  page.evaluate((now) => {
    Object.assign(window.seen, now);
  }, seen);

const press = (page: Page, name: string) => page.getByRole('button', { name }).click();

/** Whether there is a face where the person sits, in what the page shows and not in the camera. */
const expectFace = (page: Page, isThere: boolean) =>
  expect
    .poll(async () => {
      const colour = await page.evaluate(() => {
        const cover = document.querySelector('canvas');
        const video = document.querySelector('video');
        const shown = cover?.hidden === false ? cover : video;
        const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
        if (!shown || !pencil) throw new Error('Nothing is shown');
        pencil.drawImage(shown, 0, 0, 1280, 720);
        return [...pencil.getImageData(640, 190, 1, 1).data.slice(0, 3)];
      });
      return SKIN.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 25);
    })
    .toBe(isThere);

/** Looks in every frame: `expect` looks once per second after a while, and the seal could be over. */
const untilHeld = (page: Page, holding: string) =>
  page.waitForFunction((text) => document.querySelector('.hint')?.textContent === text, holding);

/** Opens the camera and takes the photo of the room, up to the question of whether it is empty. */
async function takePhoto(page: Page): Promise<void> {
  await press(page, texts.start);
  await see(page, { person: false });
  await press(page, texts.takePhoto);
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
  await see(page, { person: true });
}

async function getReady(page: Page): Promise<void> {
  await takePhoto(page);
  await press(page, texts.empty);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 60_000 });
  await expectFace(page, true);
}

/** Long enough for the key to repeat, when another button may already be there. */
async function holdEnter(page: Page): Promise<void> {
  for (let time = 0; time < 4; time++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(100);
  }
  await page.keyboard.up('Enter');
}

/** After a trial no camera keeps its light on, and no worker keeps a model open. */
async function expectAllOff(page: Page, cameras = 1): Promise<void> {
  const tracks = await page.evaluate(() =>
    window.cameras.flatMap((camera) => camera.getTracks().map((track) => track.readyState)),
  );
  expect(tracks).toEqual(Array.from({ length: cameras }, () => 'ended'));
  await expect.poll(() => page.workers().length).toBe(0);
}

test.use({ locale: 'en' });
test.slow();

test('the seal makes the person vanish, and brings them back', async ({ page, baseURL }) => {
  const problems = watchProblems(page, baseURL);
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  // Nobody does the seal, and nothing happens.
  await page.waitForTimeout(2_000);
  await expect(page.getByText(texts.looking)).toBeVisible();

  for (let time = 0; time < 2; time++) {
    await see(page, { seal: true });
    await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
    await expectFace(page, false);
    // Still held: it does not count again until the hands go down.
    await page.waitForTimeout(1_500);
    await see(page, { seal: false });
    await page.waitForTimeout(1_000);
    await expect(page.getByText(texts.gone)).toBeVisible();
    await expectFace(page, false);

    await see(page, { seal: true });
    await expect(page.getByText(texts.back)).toBeVisible({ timeout: 15_000 });
    await expectFace(page, true);
    // Here again, what is seen is the camera and not a painting of it.
    await expect(page.locator('canvas')).toBeHidden();
    await see(page, { seal: false });
    await page.waitForTimeout(1_000);
  }
  await press(page, texts.off);
  await expect(page.getByText(texts.cameraOff)).toBeVisible();
  await expectAllOff(page);
  expect(problems).toEqual([]);
});

test('another photo can be taken at any moment, also by somebody who is gone', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });

  await see(page, { seal: false, person: false });
  await press(page, texts.retake);
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await see(page, { person: true });
  // The button to take another one comes next, and the same key would press it.
  await expect(page.getByRole('button', { name: texts.empty })).toBeFocused();
  await holdEnter(page);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 30_000 });
  await expectFace(page, true);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
});

test('without sound or a cut they vanish anyway, and can take another photo', async ({ page }) => {
  await fakeCamera(page);
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        throw new Error('No sound');
      }
    };
    window.Worker = class extends Worker {
      override postMessage(question: { ask: string }, give?: unknown) {
        // As when there is no memory left: the worker is gone, and not only this cut.
        if (question.ask === 'cut') this.dispatchEvent(new ErrorEvent('error'));
        else super.postMessage(question, give as Transferable[]);
      }
    };
  });
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
  await see(page, { seal: false, person: false });
  await press(page, texts.retake);
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await press(page, texts.empty);
  await expect(page.getByText(texts.looking)).toBeVisible();
  await see(page, { person: true, seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
});

test('when the picture turns it asks for another photo, and shows nobody who is gone', async ({
  page,
}) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  const expectRoomAsItWas = async () => {
    await page.waitForTimeout(1_500);
    await expect(page.getByText(texts.gone)).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.locator('canvas')).toHaveJSProperty('width', 1280);
    await expect(page.locator('canvas')).toHaveJSProperty('height', 720);
  };
  // While they fade.
  await see(page, { seal: false, turned: true });
  await expectRoomAsItWas();
  // While they hold the seal to come back.
  await see(page, { seal: true, turned: false });
  await untilHeld(page, texts.holding);
  await see(page, { seal: false, turned: true });
  await expectRoomAsItWas();

  await see(page, { seal: true });
  await expect(page.getByText(texts.turned)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('canvas')).toBeHidden();
  await see(page, { seal: false, person: false });
  await press(page, texts.takePhoto);
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await press(page, texts.empty);
  await expect(page.getByText(texts.looking)).toBeVisible({ timeout: 15_000 });

  await see(page, { turned: false });
  await expect(page.getByText(texts.turned)).toBeVisible({ timeout: 5_000 });
});

/** The cut never arrives. The page waits for it for a while, and then they leave without it. */
async function withoutCuts(page: Page): Promise<void> {
  await fakeCamera(page);
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      override postMessage(question: { ask: string }, give?: unknown) {
        if (question.ask !== 'cut') super.postMessage(question, give as Transferable[]);
      }
    };
  });
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await untilHeld(page, texts.holding);
}

test('another seal while the cut is waited for does not bring them back', async ({ page }) => {
  await withoutCuts(page);
  const goneFor = await page.evaluate(
    ({ gone, back }) =>
      new Promise<number>((resolve) => {
        const hint = document.querySelector('.hint');
        const ring = document.querySelector<SVGElement>('.ring');
        if (!hint || !ring) throw new Error('Something of the page is not there');
        // The hands go down when the circle closes, and up again before the page stops waiting for the cut.
        const closed = new MutationObserver(() => {
          if (ring.style.getPropertyValue('--held') !== '1') return;
          closed.disconnect();
          window.seen.seal = false;
          setTimeout(() => (window.seen.seal = true), 500);
        });
        closed.observe(ring, { attributes: true });
        let since = Infinity;
        const tell = () => {
          resolve(performance.now() - since);
        };
        new MutationObserver(() => {
          if (hint.textContent === back) tell();
          if (hint.textContent !== gone || since < Infinity) return;
          since = performance.now();
          setTimeout(tell, 2_400);
        }).observe(hint, { childList: true });
      }),
    texts,
  );
  // One that starts when they are already gone takes one second, and then this long for its cut.
  expect(goneFor).toBeGreaterThanOrEqual(2_399);
});

test('when the picture turns while the cut is waited for, nobody vanishes', async ({ page }) => {
  await withoutCuts(page);
  await page.waitForTimeout(1_300);
  await see(page, { turned: true });
  await expect(page.getByText(texts.turned)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('canvas')).toBeHidden();
});

test('a photo with somebody in it can be taken again', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await press(page, texts.start);
  await press(page, texts.takePhoto);
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, true);
  await see(page, { person: false });
  await press(page, texts.retake);
  await expect(page.getByText(texts.stepOut)).toBeVisible();
  await expect(page.getByText(texts.isEmpty)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
});

/** From the smallest phone to where the text goes next to the buttons, at both sides of each change. */
const SIZES = [
  [320, 640],
  [390, 780],
  [768, 1024],
  [960, 700],
  [1140, 750],
  [1280, 720],
  [1663, 875],
] as const;

for (const language of ['en', 'es'] as const) {
  test.describe(language, () => {
    test.use({ locale: language });

    test('everything fits on any screen, and nothing covers a button', async ({ page }) => {
      const { start, off, takePhoto, isEmpty, empty, retake, ...says } = TEXTS[language];
      await fakeCamera(page);
      await page.goto('./');
      // With the hands close to the camera, the circle around them covers everything. And the letters of
      // some computers are wide.
      await page.addStyleTag({
        content: `.ring { width: 60rem !important; height: 60rem !important }
          * { font-family: Verdana, 'DejaVu Sans' !important; transition: none !important }`,
      });
      const expectToFit = async (names: string[]) => {
        for (const [width, height] of SIZES) {
          await page.setViewportSize({ width, height });
          await test.step(`${String(width)} pixels wide`, () => expectToFitHere(names));
        }
      };
      const expectToFitHere = async (names: string[]) => {
        const bar = await page.locator('.bar').boundingBox();
        const hint = await page.getByRole('status').boundingBox();
        const last = await page.getByRole('button', { name: names.at(-1) ?? '' }).boundingBox();
        if (!bar || !hint || !last) throw new Error('Something under the video is not there');
        expect(hint.y).toBeGreaterThanOrEqual(bar.y);
        expect(last.y + last.height).toBeLessThanOrEqual(bar.y + bar.height);
        for (const name of names) {
          const button = page.getByRole('button', { name });
          // This is a click that does nothing, and it fails if something is over the button.
          await button.click({ trial: true, timeout: 5_000 });
          // Not 1: the page scrolls by whole pixels.
          await expect(button).toBeInViewport({ ratio: 0.98 });
        }
        const drawing = await page.locator('.drawing').boundingBox();
        const corner = await page.getByRole('button', { name: off }).boundingBox();
        if (!drawing || !corner) throw new Error('Something over the video is not there');
        expect(corner.x + corner.width).toBeLessThanOrEqual(drawing.x);
      };
      await press(page, start);
      await expect(page.getByText(says.photoFirst)).toBeVisible();
      await expectToFit([off, takePhoto]);
      await see(page, { person: false });
      await press(page, takePhoto);
      await expect(page.getByText(isEmpty)).toBeVisible({ timeout: 15_000 });
      await expectToFit([off, retake, empty]);
      await see(page, { person: true });
      await press(page, empty);
      await expect(page.getByText(says.looking)).toBeVisible({ timeout: 60_000 });
      await see(page, { seal: true });
      await untilHeld(page, says.holding);
      await expect(page.getByText(says.gone)).toBeVisible({ timeout: 15_000 });
      await expectToFit([off, retake]);
    });
  });
}

test('does not count while nobody can see the page', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
    }, hidden);
  await hide(true);
  await see(page, { seal: true });
  await page.waitForTimeout(2_500);
  await expect(page.getByText(texts.looking)).toBeVisible();
  await hide(false);
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
});

test('can be ended while the models arrive, and started again', async ({ page }) => {
  await fakeCamera(page);
  await page.route('**/*.onnx', () => undefined);
  await page.goto('./');
  await press(page, texts.start);
  for (const cameras of [1, 2]) {
    await expect(page.getByText(texts.photoFirst)).toBeVisible();
    // The person sees that the camera is on, and the keyboard is already on what comes next.
    await expect(page.locator('video')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: texts.takePhoto })).toBeFocused();
    if (cameras === 2) {
      await holdEnter(page);
      await expect(page.getByRole('button', { name: texts.empty })).toBeFocused({
        timeout: 15_000,
      });
      await holdEnter(page);
      await expect(page.getByText(texts.loading)).toBeVisible();
    }
    await press(page, texts.off);
    await expect(page.getByText(texts.cameraOff)).toBeVisible();
    await expectAllOff(page, cameras);
    if (cameras === 1) await press(page, texts.again);
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('says so when the camera is unplugged', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await page.evaluate(() => {
    for (const track of window.cameras.flatMap((camera) => camera.getTracks())) {
      track.stop();
      // Only a real camera says it by itself.
      track.dispatchEvent(new Event('ended'));
    }
  });
  await expect(page.getByText(texts.problems.unplugged)).toBeVisible();
  await expect(page.getByRole('button', { name: texts.again })).toBeFocused();
  await expectAllOff(page);
});

test('says what to do when the camera is not allowed', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'));
  });
  await page.goto('./');
  await press(page, texts.start);
  await expect(page.getByText(texts.problems.blocked)).toBeVisible();
  await expect(page.getByRole('button', { name: texts.again })).toBeFocused();
  await expect.poll(() => page.workers().length).toBe(0);
});

test('says so when a model does not arrive', async ({ page }) => {
  await fakeCamera(page);
  await page.route('**/*.onnx', (route) => route.abort());
  await page.goto('./');
  await takePhoto(page);
  await press(page, texts.empty);
  await expect(page.getByText(texts.problems.model)).toBeVisible({ timeout: 30_000 });
  await expectAllOff(page);
});
