import { expect, test, type Page } from '@playwright/test';
import { TEXTS } from '../src/site/texts';
import { WAYS } from '../src/ways/way';
import { drawCamera, see, SKIN, WALL } from './drawn-camera';
import { watchProblems } from './problems';

const texts = TEXTS.en;

declare global {
  interface Window {
    /** Every camera the page got. */
    cameras: MediaStream[];
    /** How many times something that is not a tone was heard. */
    noises: number;
    /** How many pictures the page gave to the model. */
    looks: number;
    /** For `holdGraphics`. */
    areGraphicsReady?: boolean;
    /** From now on, the clock of the page goes this many times faster. */
    setSpeed: (speed: number) => void;
  }
}

async function fakeCamera(page: Page): Promise<void> {
  await drawCamera(page);
  await page.addInitScript(() => {
    window.cameras = [];
    window.noises = 0;
    window.looks = 0;
    window.Worker = class extends Worker {
      override postMessage(question: { ask: string }, give?: unknown) {
        if (question.ask === 'read') window.looks++;
        super.postMessage(question, give as Transferable[]);
      }
    };
    const real = performance.now.bind(performance);
    const clock = { from: 0, base: 0, speed: 1 };
    performance.now = () => clock.base + (real() - clock.from) * clock.speed;
    window.setSpeed = (speed) => {
      Object.assign(clock, { base: performance.now(), from: real(), speed });
    };
    window.AudioBufferSourceNode.prototype.start = function (when) {
      window.noises++;
      AudioScheduledSourceNode.prototype.start.call(this, when);
    };
    navigator.mediaDevices.getUserMedia = () => {
      const camera = window.openDrawnCamera();
      window.cameras.push(camera);
      return Promise.resolve(camera);
    };
  });
}

/**
 * Waits until the page saw that the hands are down, or the next seal does not count. That takes two bad
 * readings, and the picture of the first one may be from before: it is over when the fourth one is asked for.
 * On a fast machine four are not enough, because the rule also asks for some time: that is the second at the end.
 */
async function untilHandsDown(page: Page): Promise<void> {
  const before = await page.evaluate(() => window.looks);
  await page.waitForFunction((before) => window.looks >= before + 4, before);
  await page.waitForTimeout(1_000);
}

const press = (page: Page, name: string) => page.getByRole('button', { name }).click();

/** The colour of one pixel of what the page shows, and not of the camera. */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const cover = document.querySelector('canvas');
      const video = document.querySelector('video');
      const shown = cover?.hidden === false ? cover : video;
      const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
      if (!shown || !pencil) throw new Error('Nothing is shown');
      pencil.drawImage(shown, 0, 0, 1280, 720);
      const [red = 0, green = 0, blue = 0] = pencil.getImageData(x, y, 1, 1).data;
      return [red, green, blue] as const;
    },
    [x, y] as const,
  );

/** How near to white is the whitest pixel around here, from 0 to 255. Smoke is grey in its folds. */
const whitestNear = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const cover = document.querySelector('canvas');
      const video = document.querySelector('video');
      const shown = cover?.hidden === false ? cover : video;
      const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
      if (!shown || !pencil) throw new Error('Nothing is shown');
      pencil.drawImage(shown, 0, 0, 1280, 720);
      const { data } = pencil.getImageData(x - 24, y - 24, 48, 48);
      let whitest = 0;
      for (let i = 0; i < data.length; i += 4) {
        whitest = Math.max(whitest, Math.min(...data.subarray(i, i + 3)));
      }
      return whitest;
    },
    [x, y] as const,
  );

/**
 * How dark is the darkest pixel around the head, from 0 to 255. Nothing in the drawing is black, but everything is for a
 * moment when somebody is back, and that is not a hole.
 */
const darkestInHead = (page: Page) =>
  page.evaluate(() => {
    const cover = document.querySelector('canvas');
    const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
    if (!cover || cover.hidden || !pencil) return 255;
    pencil.drawImage(cover, 0, 0, 1280, 720);
    if (Math.max(...pencil.getImageData(1240, 40, 1, 1).data.subarray(0, 3)) < 60) return 255;
    const { data } = pencil.getImageData(540, 60, 200, 200);
    let darkest = 255;
    for (let i = 0; i < data.length; i += 4) {
      darkest = Math.min(darkest, Math.max(...data.subarray(i, i + 3)));
    }
    return darkest;
  });

/** Whether there is a face where the person sits. */
const expectFace = (page: Page, isThere: boolean) =>
  expect
    .poll(async () => {
      const colour = await colourAt(page, 640, 190);
      return SKIN.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 25);
    })
    .toBe(isThere);

/** What the screen shows where the face goes, and not what the page thinks that it painted. */
async function isFaceOnScreen(page: Page): Promise<boolean> {
  const shown = page.locator('video');
  const { width, height } = await shown.evaluate(({ clientWidth, clientHeight }) => ({
    width: clientWidth,
    height: clientHeight,
  }));
  const scale = Math.max(width / 1280, height / 720);
  const { x, y } = (await shown.boundingBox()) ?? { x: 0, y: 0 };
  const picture = await page.screenshot({
    clip: { x: x + width / 2, y: y + height / 2 + (190 - 360) * scale, width: 4, height: 4 },
  });
  const colour = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const pencil = new OffscreenCanvas(4, 4).getContext('2d');
    pencil?.drawImage(image, 0, 0);
    return [...(pencil?.getImageData(1, 1, 1, 1).data ?? [])];
  }, picture.toString('base64'));
  return SKIN.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 25);
}

/** Whether there is a log where the person was: what is behind it, and what they wear, is blue. */
const expectLog = (page: Page, isThere: boolean, x = 640) =>
  expect
    .poll(async () => {
      const [, green, blue] = await colourAt(page, x, 480);
      return green > blue;
    })
    .toBe(isThere);

/** The last colour that was painted here, once the camera is seen again. */
const lastPainted = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) =>
      new Promise<readonly number[]>((resolve) => {
        const pencil = new OffscreenCanvas(1280, 720).getContext('2d', {
          willReadFrequently: true,
        });
        let last: readonly number[] = [];
        const look = () => {
          const cover = document.querySelector('canvas');
          if (!cover || !pencil || cover.hidden) {
            resolve(last);
            return;
          }
          pencil.drawImage(cover, 0, 0, 1280, 720);
          last = [...pencil.getImageData(x, y, 1, 1).data];
          requestAnimationFrame(look);
        };
        look();
      }),
    [x, y] as const,
  );

/**
 * Everything goes slowly from the moment when the circle closes, before they turn: on a slow machine the first
 * painting can stop the page for longer than what has to be seen is there.
 */
const slowDownWhenSealed = (page: Page) =>
  page.evaluate(() => {
    const ring = document.querySelector<SVGElement>('.ring');
    if (!ring) throw new Error('No ring');
    const watch = new MutationObserver(() => {
      if (ring.style.getPropertyValue('--held') !== '1') return;
      window.setSpeed(0.1);
      watch.disconnect();
    });
    watch.observe(ring, { attributeFilter: ['style'] });
  });

/**
 * Does the seal, and what comes after it lasts. The clock is slow also while it is held: who is not cut out in time only
 * fades, and a slow machine needs longer for that.
 */
async function sealSlowly(page: Page): Promise<void> {
  await slowDownWhenSealed(page);
  await page.evaluate(() => {
    window.setSpeed(0.2);
  });
  await see(page, { seal: true });
}

/** Does the seal, and waits for something almost white here. Only the window of the room is. */
async function sealUntilSmoke(page: Page, turned: string, x = 640, y = 190): Promise<void> {
  await slowDownWhenSealed(page);
  await see(page, { seal: true });
  await expect(page.getByText(turned)).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => whitestNear(page, x, y), { intervals: [50], timeout: 30_000 })
    .toBeGreaterThan(190);
  await page.evaluate(() => {
    window.setSpeed(1);
  });
}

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
// One after the other, this file alone would take almost all of the time that the checks of a pull request have.
test.describe.configure({ mode: 'parallel' });

test('the seal makes the person vanish, and brings them back', async ({ page, baseURL }) => {
  const problems = watchProblems(page, baseURL);
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  // Nobody does the seal, and nothing happens.
  await page.waitForTimeout(2_000);
  await expect(page.getByText(texts.looking)).toBeVisible();

  for (let time = 0; time < 2; time++) {
    await sealUntilSmoke(page, texts.gone);
    await expect(page.getByText(texts.gone)).toBeVisible();
    await expectFace(page, false);
    await expectLog(page, true);
    // The smoke, and the log that lands and jumps.
    expect(await page.evaluate(() => window.noises)).toBe(time * 4 + 3);
    // Still held: it does not count again until the hands go down.
    await page.waitForTimeout(1_500);
    await see(page, { seal: false });
    await untilHandsDown(page);
    await expect(page.getByText(texts.gone)).toBeVisible();
    await expectFace(page, false);

    const last = lastPainted(page, 640, 650);
    await sealUntilSmoke(page, texts.back);
    await expect(page.getByText(texts.back)).toBeVisible();
    await expectFace(page, true);
    expect(await page.evaluate(() => window.noises)).toBe(time * 4 + 4);
    // What they wear is blue: the log went away inside the smoke, and not with it.
    const [, green = 0, blue = 0] = await last;
    expect(blue).toBeGreaterThan(green + 20);
    // Here again, what is seen is the camera and not a painting of it.
    await expect(page.locator('canvas')).toBeHidden();
    await see(page, { seal: false });
    await expectLog(page, false);
    await untilHandsDown(page);
  }
  await press(page, texts.off);
  await expect(page.getByText(texts.cameraOff)).toBeVisible();
  await expectAllOff(page);
  expect(problems).toEqual([]);
});

test('the person can break up into crows, and choose another way for the next time', async ({
  page,
}) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await page.getByText(texts.ways.crows, { exact: true }).click();
  const glass = [200, 200] as const;
  const [red, green, blue] = await colourAt(page, ...glass);
  /** The window of the room, which is almost white, is seen red. */
  const expectRed = async (turned: string) => {
    await expect
      .poll(
        async () => {
          const [red, green] = await colourAt(page, ...glass);
          return red > green * 2;
        },
        { intervals: [50], timeout: 30_000 },
      )
      .toBe(true);
    await page.evaluate(() => {
      window.setSpeed(1);
    });
    await expect(page.getByText(turned)).toBeVisible();
  };
  await sealSlowly(page);
  await expectRed(texts.gone);
  await expectLog(page, false);
  // The wings and the voices of the crows.
  expect(await page.evaluate(() => window.noises)).toBe(8);

  // Whoever is gone comes back as they left.
  await page.getByText(texts.ways.smoke, { exact: true }).click();
  await see(page, { seal: false });
  await page.waitForTimeout(3_000);
  // Not before: under the red, a face does not have its colour.
  await expectFace(page, false);
  // Nothing of it is left in the room.
  const after = await colourAt(page, ...glass);
  [red, green, blue].forEach((part, i) => {
    expect(Math.abs(part - (after[i] ?? 0))).toBeLessThan(12);
  });
  await untilHandsDown(page);
  await sealSlowly(page);
  await expectRed(texts.back);
  await expectFace(page, true);
  await expect(page.locator('canvas')).toBeHidden();

  await see(page, { seal: false });
  await untilHandsDown(page);
  await sealUntilSmoke(page, texts.gone);
  await expectLog(page, true);
  await expectFace(page, false);
});

test('a spiral can swallow the person, and give them back', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await page.getByText(texts.ways.spiral, { exact: true }).click();
  const glass = [200, 200] as const;
  const before = await colourAt(page, ...glass);
  for (const [turned, isThere] of [
    [texts.gone, false],
    [texts.back, true],
  ] as const) {
    await sealSlowly(page);
    await expect
      .poll(() => darkestInHead(page), { intervals: [50], timeout: 30_000 })
      .toBeLessThan(12);
    await page.evaluate(() => {
      window.setSpeed(1);
    });
    await expect(page.getByText(turned)).toBeVisible();
    await expectFace(page, isThere);
    await see(page, { seal: false });
    await page.waitForTimeout(2_500);
    // Also when it is over: in the middle, whoever is there has not their face in its place.
    await expectFace(page, isThere);
    await expectLog(page, false);
    // The room is as it was.
    const after = await colourAt(page, ...glass);
    before.forEach((part, i) => {
      expect(Math.abs(part - (after[i] ?? 0))).toBeLessThan(12);
    });
    await untilHandsDown(page);
  }
  await expect(page.locator('canvas')).toBeHidden();
});

test('whoever is gone comes back as they left, also when they chose others in the meantime', async ({
  page,
}) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 30_000 });
  await see(page, { seal: false });
  await expectLog(page, true);
  // Only what is used stays open, and the smoke is: they are in it.
  for (const way of ['spiral', 'crows', 'spiral'] as const) {
    await page.getByText(texts.ways[way], { exact: true }).click();
    await page.waitForTimeout(500);
  }
  await expectLog(page, true);
  await untilHandsDown(page);
  const noises = await page.evaluate(() => window.noises);
  await see(page, { seal: true });
  await expect(page.getByText(texts.back)).toBeVisible({ timeout: 30_000 });
  // Who only fades does it without a sound.
  await expect.poll(() => page.evaluate(() => window.noises)).toBeGreaterThan(noises);
  // The hands are where the log was.
  await see(page, { seal: false });
  await expectLog(page, false);
  await expectFace(page, true);
});

/**
 * How far the strangest pixel of their face is, from 0 to 255, from all the colours between their skin and the wall
 * behind it: whoever is there, is not, or only fades has no other.
 */
const strangestInFace = (page: Page) =>
  page.evaluate(
    ([skin, wall]) => {
      const cover = document.querySelector('canvas');
      const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
      if (!cover || cover.hidden || !pencil) return 0;
      pencil.drawImage(cover, 0, 0, 1280, 720);
      const { data } = pencil.getImageData(616, 166, 48, 48);
      const across = wall.map((part, j) => part - (skin[j] ?? 0));
      const long = across.reduce((sum, part) => sum + part * part, 0);
      let strangest = 0;
      for (let i = 0; i < data.length; i += 4) {
        const from = skin.map((part, j) => (data[i + j] ?? 0) - part);
        const along = across.reduce((sum, part, j) => sum + part * (from[j] ?? 0), 0) / long;
        const faded = Math.min(1, Math.max(0, along));
        const far = from.map((part, j) => Math.abs(part - faded * (across[j] ?? 0)));
        strangest = Math.max(strangest, ...far);
      }
      return strangest;
    },
    [SKIN, WALL] as const,
  );

// The first three have their own tests.
for (const way of WAYS.slice(3)) {
  test(`the person can leave in "${way}", and come back`, async ({ page }) => {
    await fakeCamera(page);
    await page.goto('./');
    // Before: then the page waits for it, and nobody leaves in the smoke because this one was not ready.
    await page.getByText(texts.ways[way], { exact: true }).click();
    await getReady(page);
    const glass = [200, 200] as const;
    const before = await colourAt(page, ...glass);
    for (const [turned, isThere] of [
      [texts.gone, false],
      [texts.back, true],
    ] as const) {
      const noises = await page.evaluate(() => window.noises);
      await sealSlowly(page);
      await expect(page.getByText(turned)).toBeVisible({ timeout: 30_000 });
      // Who only fades does it without a sound, and nothing else is seen in their place.
      await expect.poll(() => page.evaluate(() => window.noises)).toBeGreaterThan(noises);
      await expect
        .poll(() => strangestInFace(page), { intervals: [50], timeout: 30_000 })
        .toBeGreaterThan(20);
      await page.evaluate(() => {
        window.setSpeed(1);
      });
      await see(page, { seal: false });
      await page.waitForTimeout(3_000);
      await expectFace(page, isThere);
      await expectLog(page, false);
      // Nothing of it is left in the room.
      const after = await colourAt(page, ...glass);
      before.forEach((part, i) => {
        expect(Math.abs(part - (after[i] ?? 0))).toBeLessThan(12);
      });
      await untilHandsDown(page);
    }
    await expect(page.locator('canvas')).toBeHidden();
  });
}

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
  // Nobody knows where the person is, and the smoke covers the corners too.
  await sealUntilSmoke(page, texts.gone, 40, 60);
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

test('without graphics for the smoke they vanish anyway', async ({ page, baseURL }) => {
  const problems = watchProblems(page, baseURL);
  await fakeCamera(page);
  await page.addInitScript(() => {
    window.OffscreenCanvas = class extends OffscreenCanvas {
      override getContext(kind: string, options?: unknown): never {
        return (kind === 'webgl2' ? null : super.getContext(kind as '2d', options)) as never;
      }
    };
  });
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
  await expectLog(page, false);
  expect(problems).toEqual([]);
});

test('when the graphics stop they vanish anyway', async ({ page }) => {
  await fakeCamera(page);
  await page.addInitScript(() => {
    window.OffscreenCanvas = class extends OffscreenCanvas {
      override getContext(kind: string, options?: unknown): never {
        const pencil = super.getContext(kind as 'webgl2', options);
        if (kind === 'webgl2') {
          window.addEventListener('graphics-stop', () => {
            pencil?.getExtension('WEBGL_lose_context')?.loseContext();
          });
        }
        return pencil as never;
      }
    };
  });
  await page.goto('./');
  await getReady(page);
  await page.evaluate(() => window.dispatchEvent(new Event('graphics-stop')));
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, false);
  // Neither the log nor its shadow on the floor.
  await page.waitForTimeout(1_000);
  await expectLog(page, false);
  const [floor, underLog] = [await colourAt(page, 340, 712), await colourAt(page, 640, 712)];
  expect(underLog).toEqual(floor);
  expect(await page.evaluate(() => window.noises)).toBe(0);
});

/** As in a browser that cannot read the camera from memory, and asks the graphics for each picture. */
const onlyGraphics = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { VideoFrame: undefined });
  });

test('a graphics card that is busy with something else does not hold up the seal', async ({
  page,
}) => {
  await fakeCamera(page);
  await page.addInitScript(() => {
    const make = window.createImageBitmap.bind(window) as (
      ...given: unknown[]
    ) => Promise<ImageBitmap>;
    window.createImageBitmap = async (...given: unknown[]) => {
      if (given[0] instanceof HTMLVideoElement) await new Promise((r) => setTimeout(r, 2_000));
      return make(...given);
    };
  });
  await page.goto('./');
  await getReady(page);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectLog(page, true);
});

test('whoever is gone stays gone when the browser loses what it painted', async ({ page }) => {
  await onlyGraphics(page);
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  expect(await isFaceOnScreen(page)).toBe(true);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectLog(page, true);
  await see(page, { seal: false });
  await untilHandsDown(page);
  // Until nothing moves, or the next frame would paint it again.
  await page.waitForTimeout(2_000);

  // As in Chrome when its graphics start again. It also stops giving pictures of the camera in the quick way.
  await page.evaluate(() => {
    document.querySelector('canvas')?.getContext('2d')?.reset();
    const make = window.createImageBitmap.bind(window) as (
      ...given: unknown[]
    ) => Promise<ImageBitmap>;
    window.createImageBitmap = (...given: unknown[]) =>
      given[0] instanceof HTMLVideoElement
        ? Promise.reject(new DOMException('No graphics', 'InvalidStateError'))
        : make(...given);
  });
  expect(await isFaceOnScreen(page)).toBe(false);
  // The camera can be painted again before the canvas is, and even before its colour.
  await expect(page.locator('video')).toBeHidden();
  await page.locator('canvas').dispatchEvent('contextrestored');
  await expectLog(page, true);
  await expectFace(page, false);

  await see(page, { seal: true });
  await expect(page.getByText(texts.back)).toBeVisible({ timeout: 15_000 });
  await expectFace(page, true);
});

for (const from of ['the graphics', 'memory']) {
  test(`empty pictures of the camera from ${from} are not hands that went down`, async ({
    page,
  }) => {
    if (from === 'the graphics') await onlyGraphics(page);
    await fakeCamera(page);
    await page.goto('./');
    await getReady(page);
    await see(page, { seal: true });
    await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
    // As in Chrome while its graphics start again. They still hold the seal.
    await page.evaluate(() => {
      const make = window.createImageBitmap.bind(window) as (
        ...given: unknown[]
      ) => Promise<ImageBitmap>;
      let left = 4;
      window.createImageBitmap = (...given: unknown[]) => {
        const [picture] = given;
        const isCamera = picture instanceof HTMLVideoElement || picture instanceof ImageData;
        return isCamera && left-- > 0 ? make(new ImageData(416, 234)) : make(...given);
      };
    });
    // Enough for the same seal to count again, also on a slow machine.
    const before = await page.evaluate(() => window.looks);
    await page.waitForFunction((before) => window.looks >= before + 10, before);
    await page.waitForTimeout(3_000);
    await expect(page.getByText(texts.gone)).toBeVisible();
    await expectFace(page, false);
  });
}

/** The browser of the tests cannot say that a program is not ready, so here it says that until `areGraphicsReady`. */
const holdGraphics = (page: Page) =>
  page.addInitScript(() => {
    const [NOT_READY, READY] = ['KHR_parallel_shader_compile', 0x91b1];
    window.OffscreenCanvas = class extends OffscreenCanvas {
      override getContext(kind: string, options?: unknown): never {
        const gl = super.getContext(kind as 'webgl2', options);
        if (kind !== 'webgl2' || !gl) return gl as never;
        const extension = gl.getExtension.bind(gl) as (name: string) => unknown;
        const parameter = gl.getProgramParameter.bind(gl);
        return Object.assign(gl, {
          getExtension: (name: string) =>
            name === NOT_READY ? { COMPLETION_STATUS_KHR: READY } : extension(name),
          getProgramParameter: (program: WebGLProgram, name: number) =>
            window.areGraphicsReady
              ? name === READY || (parameter(program, name) as unknown)
              : false,
        }) as never;
      }
    };
    // It gives up after a while, and here only the test may end it.
    AbortSignal.timeout = () => new AbortController().signal;
  });

test('another way can be chosen while the first one gets ready', async ({ page }) => {
  await fakeCamera(page);
  await holdGraphics(page);
  await page.goto('./');
  await takePhoto(page);
  await press(page, texts.empty);
  // By now the models are there, and only the graphics are missing.
  await page.waitForTimeout(4_000);
  await expect(page.getByText(texts.loading)).toBeVisible();
  // The crows need no graphics, and the smoke never gets ready.
  await page.getByText(texts.ways.crows, { exact: true }).click();
  await expect(page.getByText(texts.looking)).toBeVisible();
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3_000);
  // The smoke would have left it.
  await expectLog(page, false);
  await expectFace(page, false);
});

test('can be ended while the graphics get ready', async ({ page, baseURL }) => {
  const problems = watchProblems(page, baseURL);
  await fakeCamera(page);
  await holdGraphics(page);
  await page.goto('./');
  await takePhoto(page);
  await press(page, texts.empty);
  await expect(page.getByText(texts.loading)).toBeVisible();
  // By now the models are there, and only the graphics are missing.
  await page.waitForTimeout(4_000);
  await expect(page.getByText(texts.loading)).toBeVisible();
  await press(page, texts.off);
  await expect(page.getByText(texts.cameraOff)).toBeVisible({ timeout: 2_000 });
  await expectAllOff(page);
  expect(problems).toEqual([]);
});

test('can be ended while the graphics get ready also by who chooses another way then', async ({
  page,
}) => {
  await fakeCamera(page);
  await holdGraphics(page);
  await page.goto('./');
  await takePhoto(page);
  await press(page, texts.empty);
  await page.waitForTimeout(4_000);
  await expect(page.getByText(texts.loading)).toBeVisible();
  const [off, crows] = await Promise.all(
    [
      page.getByRole('button', { name: texts.off }),
      page.getByRole('radio', { name: texts.ways.crows }),
    ].map((one) => one.elementHandle()),
  );
  // One right after the other, with nothing in the middle.
  await page.evaluate(
    (both) => {
      for (const one of both) (one as HTMLElement).click();
    },
    [off, crows],
  );
  await expect(page.getByText(texts.cameraOff)).toBeVisible();
  await expectAllOff(page);
});

test('for who asks for less motion there is a log, and no smoke', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  let whitest = 0;
  await see(page, { seal: true });
  const gone = page.getByText(texts.gone);
  while (!(await gone.isVisible())) await page.waitForTimeout(20);
  for (let look = 0; look < 15; look++) {
    whitest = Math.max(whitest, await whitestNear(page, 640, 190));
  }
  expect(whitest).toBeLessThan(190);
  await expectFace(page, false);
  await expectLog(page, true);
  expect(await page.evaluate(() => window.noises)).toBe(0);
});

test('the smoke covers the log too when they come back in another place', async ({ page }) => {
  await fakeCamera(page);
  await page.goto('./');
  await getReady(page);
  // Without a cut the log falls in the middle, so here it is waited for much longer.
  await page.evaluate(() => {
    const wait = window.setTimeout.bind(window);
    window.setTimeout = ((then: () => void, time = 0) =>
      wait(then, time < 1_000 ? time : time * 10)) as typeof setTimeout;
  });
  await see(page, { seal: true, aside: -300 });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 15_000 });
  await expectLog(page, true, 340);
  await see(page, { seal: false, aside: 300 });
  await untilHandsDown(page);
  await page.waitForTimeout(1_500);
  await sealUntilSmoke(page, texts.back, 340, 480);
  await expect(page.getByText(texts.back)).toBeVisible();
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
  await untilHandsDown(page);
  // While they hold the seal to come back. Slowly, or on a slow machine the next look is already the last one.
  await page.evaluate(() => {
    window.setSpeed(0.2);
  });
  await see(page, { seal: true, turned: false });
  await untilHeld(page, texts.holding);
  await see(page, { seal: false, turned: true });
  await page.evaluate(() => {
    window.setSpeed(1);
  });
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
        const hint = await page.locator('.bar').getByRole('status').boundingBox();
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
        const corner = await page.getByRole('button', { name: off }).boundingBox();
        if (!corner) throw new Error('Something over the video is not there');
        const drawingLocator = page.locator('.drawing');
        if (await drawingLocator.isVisible()) {
          const drawing = await drawingLocator.boundingBox();
          if (!drawing) throw new Error('Something over the video is not there');
          const overlaps =
            corner.x < drawing.x + drawing.width &&
            corner.x + corner.width > drawing.x &&
            corner.y < drawing.y + drawing.height &&
            corner.y + corner.height > drawing.y;
          expect(overlaps).toBe(false);
        }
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

test('what finds the eyes holds nothing up when it does not arrive', async ({ page }) => {
  await fakeCamera(page);
  let asked = 0;
  await page.route('**/yunet*.onnx', () => {
    asked++;
  });
  await page.goto('./');
  await getReady(page);
  expect(asked).toBe(1);
  await see(page, { seal: true });
  await expect(page.getByText(texts.gone)).toBeVisible({ timeout: 30_000 });
  await expectFace(page, false);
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
