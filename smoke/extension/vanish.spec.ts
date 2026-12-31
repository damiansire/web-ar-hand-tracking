import { readFileSync } from 'node:fs';
import { expect, type FrameLocator, type Locator, type Page, type Worker } from '@playwright/test';
import { STOP } from '../../src/extension/messages';
import { TEXTS } from '../../src/extension/texts';
import { WAYS } from '../../src/ways/way';
import { see, SKIN } from '../drawn-camera';
import { test } from './call';

const texts = TEXTS.en;

test.use({ isDrawn: true, locale: 'en' });
test.slow();
// One after the other, this file alone would take almost all of the time that the checks of a pull request have.
test.describe.configure({ mode: 'parallel' });

const panelOf = (call: Page): FrameLocator => call.frameLocator('iframe');

/** Waits for the iframe to grow around the panel, then clicks until Chrome sends the click into it instead of the page behind it. */
async function clickInPanel(call: Page, target: Locator): Promise<void> {
  await target.waitFor();
  await expect
    .poll(
      async () => {
        const bodyHeight = await panelOf(call)
          .locator('body')
          .evaluate((body: HTMLElement) => body.offsetHeight);
        const frameHeight = await call
          .locator('iframe')
          .evaluate((frame) => frame.getBoundingClientRect().height);
        return bodyHeight > 0 && frameHeight >= bodyHeight - 1;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  await expect
    .poll(
      async () => {
        const handle = await target.elementHandle();
        try {
          await handle.evaluate((el) => {
            if (!(el instanceof HTMLElement)) return;
            delete el.dataset['smokeClicked'];
            if ('smokeClickWatched' in el.dataset) return;
            el.dataset['smokeClickWatched'] = '';
            el.addEventListener(
              'click',
              () => {
                el.dataset['smokeClicked'] = '';
              },
              { capture: true },
            );
          });
          await target.click();
          return await handle
            .evaluate((el) => el instanceof HTMLElement && 'smokeClicked' in el.dataset)
            .catch(() => true);
        } finally {
          await handle.dispose();
        }
      },
      { intervals: [200, 500, 1_000], timeout: 15_000 },
    )
    .toBe(true);
}

async function press(call: Page, name: string): Promise<void> {
  await clickInPanel(call, panelOf(call).getByRole('button', { name }));
}

/** Runs this in the question about the photo: a window of the extension, which Playwright does not take for a page. */
async function inQuestion(call: Page, expression: string): Promise<unknown> {
  const browser = await call.context().browser()?.newBrowserCDPSession();
  if (!browser) throw new Error('No browser');
  try {
    const find = async () => {
      const { targetInfos } = await browser.send('Target.getTargets');
      // Its title is there once it has loaded: what is asked before is never answered.
      return targetInfos.find(
        ({ url, title }) => url.includes('/question.html') && title === texts.name,
      )?.targetId;
    };
    await expect.poll(find, { timeout: 30_000 }).toBeDefined();
    const targetId = (await find()) ?? '';
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId });
    const answer = new Promise<unknown>((resolve, reject) => {
      browser.on('Target.receivedMessageFromTarget', ({ message }) => {
        const { result, error } = JSON.parse(message) as {
          result?: { result: { value: unknown } };
          error?: unknown;
        };
        if (result) resolve(result.result.value);
        if (error) reject(new Error(JSON.stringify(error)));
      });
    });
    const params = { expression, awaitPromise: true, returnByValue: true };
    const message = JSON.stringify({ id: 1, method: 'Runtime.evaluate', params });
    await browser.send('Target.sendMessageToTarget', { sessionId, message });
    return await answer;
  } finally {
    await browser.detach();
  }
}

/** Presses after reading it. It answers before, because the window closes. */
const SAME = `new Promise((resolve) => {
  const isThere = setInterval(() => {
    if (!document.images[0]?.naturalWidth) return;
    clearInterval(isThere);
    setTimeout(() => document.querySelector('.main').click(), 1_500);
    resolve();
  }, 50);
})`;

const pressSame = async (call: Page) => {
  await press(call, texts.seePhoto);
  await inQuestion(call, SAME);
};

const expectToSay = (call: Page, text: string) =>
  expect(panelOf(call).getByText(text)).toBeVisible({ timeout: 30_000 });

const join = (call: Page) =>
  call.evaluate(async () => {
    window.call = await window.join();
  });

async function choose(call: Page, way: string): Promise<void> {
  await clickInPanel(call, panelOf(call).getByText(way));
  await expect(panelOf(call).getByRole('radio', { name: way })).toBeChecked();
}

/** The colours of some places of one same picture that arrives to the others, through a connection as the one of a call. */
const coloursAt = (call: Page, ...places: (readonly [x: number, y: number])[]) =>
  call.evaluate((places) => {
    const others = document.querySelector<HTMLVideoElement>('#others');
    const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
    if (!others || !pencil) throw new Error('Nothing arrives');
    pencil.drawImage(others, 0, 0, 1280, 720);
    return places.map(([x, y]) => [...pencil.getImageData(x, y, 1, 1).data.subarray(0, 3)]);
  }, places);

const colourAt = async (call: Page, x: number, y: number) =>
  (await coloursAt(call, [x, y]))[0] ?? [];

const isFace = (colour: readonly number[]) =>
  SKIN.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 30);

/** On a busy computer, what is sent can take some seconds to arrive. */
const expectFace = (call: Page, isThere: boolean, timeout = 30_000) =>
  expect.poll(async () => isFace(await colourAt(call, 640, 190)), { timeout }).toBe(isThere);

/**
 * When the engine stops, there is less time: if nobody tells the page of the call, it gives the camera back alone after 20
 * seconds, and that would pass.
 */
const expectFaceAtOnce = (call: Page) => expectFace(call, true, 15_000);

/** The engine brought them back. When it does not, and the page gives the camera back alone, the panel says it. */
async function expectBack(call: Page): Promise<void> {
  await expectFace(call, true);
  await expect(panelOf(call).getByText(texts.failed)).toBeHidden();
}

/** What is behind their head. */
const WALL = [141, 151, 165];

/** That they are gone, whatever covers them as they leave: red, smoke, or a log that falls. */
const expectWall = (call: Page) =>
  expect
    .poll(
      async () => {
        const colour = await colourAt(call, 640, 190);
        return WALL.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 15);
      },
      { timeout: 30_000 },
    )
    .toBe(true);

/** What they wear is blue, and what is behind the log too. */
const expectLog = (call: Page) =>
  expect
    .poll(async () => {
      const [, green = 0, blue = 0] = await colourAt(call, 640, 480);
      return green > blue;
    })
    .toBe(true);

function engineOf(call: Page) {
  const engine = call.workers().find((worker) => worker.url().includes('engine.worker'));
  if (!engine) throw new Error('No engine');
  return engine;
}

/**
 * How fast the time of the engine goes, from 0 to 1. On a slow computer, what is seen only in the middle of leaving is
 * over before it can be looked at.
 */
const setSpeed = (call: Page, speed: number) =>
  engineOf(call).evaluate((speed) => {
    const real = () => Performance.prototype.now.call(performance);
    const [base, from] = [performance.now(), real()];
    performance.now = () => base + (real() - from) * speed;
  }, speed);

/** Opens the camera, takes the photo of the room, and waits until the seal is looked for. */
async function getReady(call: Page): Promise<void> {
  await join(call);
  await takePhoto(call);
}

/** The one of their empty room, and it is empty. */
async function takePhoto(call: Page): Promise<void> {
  await expectToSay(call, texts.first);
  await see(call, { person: false });
  await press(call, texts.takePhoto);
  await expectToSay(call, texts.isEmpty);
  await see(call, { person: true });
  await press(call, texts.empty);
  await expectToSay(call, texts.looking);
  await expectFace(call, true);
}

async function vanish(call: Page): Promise<void> {
  await see(call, { seal: true });
  await expectToSay(call, texts.gone);
  await expectToSay(call, texts.heard);
  await expectFace(call, false);
  // Before the wall there is smoke, and a log that falls: its wood, seen through the smoke, has almost the colour of a face.
  await expectWall(call);
  await expectLog(call);
}

/** The button of the extension is out of the page, where a test cannot press it. */
async function extensionOf(call: Page): Promise<Worker> {
  // It can start later than the page.
  return call.context().serviceWorkers()[0] ?? (await call.context().waitForEvent('serviceworker'));
}

const pressButton = async (call: Page) =>
  (await extensionOf(call)).evaluate(async () => {
    const { tabs, action } = chrome as unknown as {
      tabs: { query: (which: object) => Promise<object[]> };
      action: { onClicked: { dispatch: (tab?: object) => void } };
    };
    const [tab] = await tabs.query({ active: true });
    action.onClicked.dispatch(tab);
  });

/** What the keys of the extension do, without a page that has to be in front. */
const pressKeys = async (call: Page) =>
  (await extensionOf(call)).evaluate(async () => {
    const { tabs, commands } = chrome as unknown as {
      tabs: { query: (which: object) => Promise<object[]> };
      commands: { onCommand: { dispatch: (command: string, tab?: object) => void } };
    };
    const [tab] = await tabs.query({ active: true });
    commands.onCommand.dispatch('turn', tab);
  });

async function failEngine(call: Page): Promise<void> {
  await engineOf(call).evaluate(() => {
    setTimeout(() => {
      throw new Error('Not today');
    });
  });
}

/** On a busy computer, the panel knows late whether it is off, and by then it can be another thing. */
const slowDownStorage = (call: Page) =>
  call.addInitScript(() => {
    if (!location.protocol.startsWith('chrome-extension')) return;
    const { local } = (
      chrome as unknown as {
        storage: { local: { get: (key: string) => Promise<unknown> } };
      }
    ).storage;
    const get = local.get.bind(local);
    local.get = async (key) => {
      const kept = await get(key);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      return kept;
    };
  });

/** Another call, and in its panel all is turned off. */
async function turnOffInAnother(call: Page): Promise<Page> {
  const other = await call.context().newPage();
  await other.goto(call.url());
  await join(other);
  await press(other, texts.turnOff);
  await expect(other.locator('iframe')).toHaveCount(0);
  return other;
}

test('the seal makes the person vanish from the call, and brings them back', async ({ call }) => {
  await getReady(call);
  // Nobody does the seal, and nothing happens.
  await call.waitForTimeout(2_000);
  await expectToSay(call, texts.looking);
  await expectFace(call, true);

  await vanish(call);
  // The same seal, still held, does not count twice.
  await call.waitForTimeout(2_000);
  await see(call, { seal: false });
  await call.waitForTimeout(2_000);
  await expectToSay(call, texts.gone);
  await expectFace(call, false);

  await see(call, { seal: true });
  await expectToSay(call, texts.back);
  await expectBack(call);
  // What arrives now is the camera again, that moves, and not a painting of it.
  await see(call, { seal: false, aside: 300 });
  await expect.poll(async () => isFace(await colourAt(call, 940, 190))).toBe(true);
});

test('they can come back with a button too', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await press(call, texts.comeBack);
  await expectToSay(call, texts.back);
  // In the middle of the smoke, and then nothing covers them.
  await panelOf(call).getByRole('button', { name: texts.retake }).click();
  await expectBack(call);
  await call.waitForTimeout(1_000);
  await expectFace(call, true);
});

test('they can leave and come back with the keys, also when the panel is hidden', async ({
  call,
}) => {
  // What fails when it hears a message is only said in the console.
  const errors: string[] = [];
  call.on('console', (line) => {
    if (line.text().includes('Error in event handler')) errors.push(line.text());
  });
  await join(call);
  await press(call, texts.hide);
  await expect(call.locator('iframe')).toBeHidden();
  // Without a photo nobody can leave, and the panel says it.
  await pressKeys(call);
  await expect(call.locator('iframe')).toBeVisible();

  await takePhoto(call);
  // Each system writes them in its own way.
  const keys = await (
    await extensionOf(call)
  ).evaluate(async () => (await chrome.commands.getAll()).find(({ name }) => name === 'turn'));
  await expectToSay(call, texts.keys(keys?.shortcut ?? ''));
  // The button says something else to the same panel.
  await pressButton(call);
  await expect(call.locator('iframe')).toBeHidden();
  // Chrome says it again and again while somebody holds them, and that is not wanting to come back.
  for (let i = 0; i < 3; i++) await pressKeys(call);
  await expectFace(call, false);
  await call.waitForTimeout(4_000);
  await expectFace(call, false);
  await expect(call.locator('iframe')).toBeHidden();
  await pressKeys(call);
  await expectBack(call);
  expect(errors).toEqual([]);
});

test.describe('with a camera that has the clock of the computer', () => {
  // As the real ones. The time of the pictures that a page draws starts at 0, and Chrome does something else with them.
  test.use({ isDrawn: false });

  test('whoever joins late sees the room, also when nothing moves in it', async ({ call }) => {
    await join(call);
    await expectToSay(call, texts.first);
    await press(call, texts.takePhoto);
    await expectToSay(call, texts.isEmpty);
    await press(call, texts.empty);
    await expectToSay(call, texts.looking);
    await pressKeys(call);
    await expectToSay(call, texts.gone);
    // The smoke is over, and the same cover is given again and again.
    await call.waitForTimeout(6_000);
    await call.evaluate(() => window.connect(window.call));
    const arrived = () =>
      call.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>('#others')?.getVideoPlaybackQuality()
            .totalVideoFrames ?? 0,
      );
    // Not only the first one, which can be sent in any case.
    const before = await arrived();
    await expect.poll(arrived, { timeout: 15_000 }).toBeGreaterThan(before + 10);
    // And it is the cover: when the engine fails, the camera arrives.
    await expectToSay(call, texts.gone);
  });
});

test('after they tried every way, the first one still does all that it has', async ({ call }) => {
  await getReady(call);
  // More of them than a browser lets paint at the same time.
  for (const way of [...WAYS, WAYS[0]]) {
    await choose(call, texts.ways[way]);
    await call.waitForTimeout(1_000);
  }
  // And faster than any of them can get ready.
  for (let i = 0; i < 3 * WAYS.length; i++) await call.keyboard.press('ArrowRight');
  await expect(panelOf(call).getByRole('radio', { name: texts.ways.smoke })).toBeChecked();
  // With the log, that somebody who only fades does not leave.
  await vanish(call);
});

test('they can break up into crows, also in the next call', async ({ call }) => {
  await getReady(call);
  await choose(call, texts.ways.crows);
  /** The window of the room, which is almost white, is seen red. */
  const expectRed = async () => {
    await expect
      .poll(
        async () => {
          const [red = 0, green = 0] = await colourAt(call, 200, 200);
          return red > green * 1.8;
        },
        { intervals: [50], timeout: 30_000 },
      )
      .toBe(true);
    await setSpeed(call, 1);
  };
  await setSpeed(call, 0.2);
  await see(call, { seal: true });
  await expectRed();
  await expectToSay(call, texts.gone);
  await expectWall(call);
  await see(call, { seal: false });
  await call.waitForTimeout(2_000);
  // By now nothing is red, so what is seen next is how they come back. With the button, a slow computer has no time to
  // cut them out before, and they fade.
  await setSpeed(call, 0.2);
  await see(call, { seal: true });
  await expectRed();
  await expectToSay(call, texts.back);
  await expectBack(call);

  await call.reload();
  await join(call);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  const crows = panelOf(call).getByRole('radio', { name: texts.ways.crows });
  await expect(crows).toBeChecked();
  await setSpeed(call, 0.2);
  await see(call, { seal: true });
  await expectRed();
  await expectWall(call);
});

test('a spiral can swallow them', async ({ call }) => {
  await getReady(call);
  await choose(call, texts.ways.spiral);
  /** In the middle of the head and not in a corner, or it is the dark moment of when somebody is back. */
  const expectHole = async () => {
    await expect
      .poll(
        async () => {
          const [head = [], corner = []] = await coloursAt(call, [640, 135], [1240, 40]);
          return Math.max(...head) < 40 && Math.max(...corner) > 60;
        },
        { intervals: [50], timeout: 30_000 },
      )
      .toBe(true);
    await setSpeed(call, 1);
  };
  /** The room is still again, and nothing is left there: with the smoke there would be a log. */
  const expectRoom = (x: number, y: number, colour: readonly number[]) =>
    expect
      .poll(async () => {
        const seen = await colourAt(call, x, y);
        return Math.max(...colour.map((part, i) => Math.abs(part - (seen[i] ?? 0))));
      })
      .toBeLessThan(15);
  await setSpeed(call, 0.2);
  await see(call, { seal: true });
  await expectHole();
  await expectToSay(call, texts.gone);
  await see(call, { seal: false });
  await expectRoom(640, 135, WALL);
  await expectRoom(640, 640, [110, 63, 53]);
  await call.waitForTimeout(2_000);
  await setSpeed(call, 0.2);
  await see(call, { seal: true });
  await expectHole();
  await expectToSay(call, texts.back);
  await expectBack(call);
});

test('with a small camera they can vanish too, also if it gets larger', async ({ call }) => {
  await see(call, { small: true });
  await getReady(call);
  await see(call, { small: false });
  await vanish(call);
});

test('whoever is gone stays gone when the graphics stop, and can come back', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await see(call, { seal: false });
  const browser = await call.context().newCDPSession(call);
  await browser.send('Browser.crashGpuProcess' as never);
  for (let i = 0; i < 15; i++) {
    const colour = await colourAt(call, 640, 190);
    expect(isFace(colour), String(colour)).toBe(false);
    await call.waitForTimeout(200);
  }
  await expectToSay(call, texts.gone);
  await press(call, texts.comeBack);
  await expectToSay(call, texts.back);
  await expectBack(call);
});

test('when the engine fails while they are gone, they know that they are seen', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await failEngine(call);
  await expectToSay(call, texts.failed);
  await expectFaceAtOnce(call);
  // With the camera that is on, and the photo that was kept.
  await press(call, texts.again);
  await expectToSay(call, texts.kept);
});

test('when the engine hangs while they are gone, they know that they are seen', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await press(call, texts.hide);
  await engineOf(call).evaluate(() => {
    setTimeout(() => {
      const end = Date.now() + 120_000;
      while (Date.now() < end);
    });
  });
  await expect
    .poll(async () => isFace(await colourAt(call, 640, 190)), { timeout: 40_000 })
    .toBe(true);
  // It cannot say it, and the panel was hidden.
  await expectToSay(call, texts.failed);
});

test('whoever is gone stays gone when the call opens the camera again', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await see(call, { seal: false });
  // Every colour that the face has in the new track, from its first picture, and then in a copy of it.
  const faces = await call.evaluate(async () => {
    for (const track of window.call.getTracks()) track.stop();
    const again = await navigator.mediaDevices.getUserMedia({ video: true });
    const [track] = again.getVideoTracks();
    if (!track) throw new Error('No camera');
    const pencil = new OffscreenCanvas(1280, 720).getContext('2d', { willReadFrequently: true });
    const faces: number[][] = [];
    for (const one of [track, track.clone()]) {
      const pictures = new MediaStreamTrackProcessor({ track: one }).readable.getReader();
      for (let i = 0; i < 20; i++) {
        const { value: frame } = await pictures.read();
        if (!frame) break;
        pencil?.drawImage(frame, 0, 0, 1280, 720);
        frame.close();
        faces.push([...(pencil?.getImageData(640, 190, 1, 1).data.subarray(0, 3) ?? [])]);
      }
      one.stop();
    }
    return faces;
  });
  expect(faces).toHaveLength(40);
  expect(faces.filter(isFace)).toEqual([]);
});

test('when another camera cannot be covered, whoever is gone knows that they are seen', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await call.evaluate(() => {
    Object.assign(window, { MediaStreamTrackProcessor: undefined });
  });
  // The browser turns off a camera that nobody has.
  const first = await call.evaluateHandle(() => window.call);
  await join(call);
  await expectFace(call, true);
  await expectToSay(call, texts.failed);
  // The first one is still on and could be covered, but the call sees them in this one.
  await press(call, texts.again);
  await call.waitForTimeout(5_000);
  await expectToSay(call, texts.noCamera);
  await call.evaluate(() => {
    window.call.getVideoTracks()[0]?.stop();
  });
  await expectToSay(call, texts.kept);
  await first.dispose();
});

test('when the panel goes away, the call gets its camera', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await call.evaluate(() => {
    document.querySelector('iframe')?.remove();
  });
  // The button of the extension shows another one, and not the one that is not there.
  await pressButton(call);
  await expect(call.locator('iframe')).toBeVisible();
  // The engine could be only late: for a while, who is gone is not shown.
  await call.waitForTimeout(5_000);
  await expectFace(call, false);
  await expect
    .poll(async () => isFace(await colourAt(call, 640, 190)), { timeout: 40_000 })
    .toBe(true);
  await see(call, { seal: false });
  // Now nobody is gone, and the button starts again when that panel is not there either.
  await call.evaluate(() => {
    document.querySelector('iframe')?.remove();
  });
  await pressButton(call);
  await expectToSay(call, texts.kept);
  // So does the next camera, with the photo that was kept.
  await join(call);
  await expectToSay(call, texts.kept);
});

test('the photo is kept for the next call, and can be taken again', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  await vanish(call);
  await press(call, texts.comeBack);
  await expectToSay(call, texts.back);
  await see(call, { seal: false, person: false });
  await press(call, texts.retake);
  await expectToSay(call, texts.isEmpty);
});

test('the photo that is used is the one that was seen, also when another call changed it', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  await call
    .context()
    .serviceWorkers()[0]
    ?.evaluate(async () => {
      const [width, height] = [1280, 720];
      const canvas = new OffscreenCanvas(width, height);
      const pencil = canvas.getContext('2d');
      if (!pencil) throw new Error('No canvas');
      pencil.fillStyle = 'green';
      pencil.fillRect(0, 0, width, height);
      const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
      const url = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
      const { storage } = chrome as unknown as {
        storage: { local: { set: (items: object) => Promise<void> } };
      };
      await storage.local.set({ photo: [{ url, width, height }] });
    });
  await pressSame(call);
  await expectToSay(call, texts.looking);
  await see(call, { seal: true });
  await expectToSay(call, texts.gone);
  // The wall behind them is grey.
  await expect
    .poll(async () => {
      const [red = 0, green = 0, blue = 0] = await colourAt(call, 500, 50);
      return green > 2 * Math.max(red, blue);
    })
    .toBe(true);
});

test('each shape of the picture has its own photo, because each call asks for its own', async ({
  call,
}) => {
  await getReady(call);
  await see(call, { person: false, turned: true });
  await expectToSay(call, texts.turned);
  await press(call, texts.takePhoto);
  await expectToSay(call, texts.isEmpty);
  await press(call, texts.empty);
  await expectToSay(call, texts.looking);

  // The photo of the first shape is still there, and then the one of the second.
  await call.reload();
  await join(call);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  await see(call, { turned: true });
  await expectToSay(call, texts.kept);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  // It fits: with another one it would ask again as soon as it sees the camera.
  await call.waitForTimeout(3_000);
  await expectToSay(call, texts.looking);

  // Also when it gets the other shape while somebody is looking at the photo of the first one.
  await call.reload();
  await join(call);
  await press(call, texts.seePhoto);
  const isUpright =
    'new Promise((resolve) => setTimeout(resolve, 1_000)).then(() => { const { naturalWidth, naturalHeight } = document.images[0]; return naturalWidth < naturalHeight; })';
  expect(await inQuestion(call, isUpright)).toBe(false);
  await see(call, { turned: true });
  await call.waitForTimeout(2_000);
  await inQuestion(call, SAME);
  await call.waitForTimeout(3_000);
  await expectToSay(call, texts.kept);
  await press(call, texts.seePhoto);
  expect(await inQuestion(call, isUpright)).toBe(true);
  await inQuestion(call, SAME);
  await expectToSay(call, texts.looking);
});

test('when the photo cannot be deleted, the panel says so', async ({ call }) => {
  await getReady(call);
  await call.addInitScript(() => {
    if (!location.protocol.startsWith('chrome-extension')) return;
    chrome.storage.local.remove = () => Promise.reject(new Error('Not today'));
  });
  await call.reload();
  await join(call);
  await press(call, texts.forget);
  await expectToSay(call, texts.notForgotten);
});

test('the photo can be deleted', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  await press(call, texts.forget);
  await expectToSay(call, texts.first);
  const kept = await (
    await extensionOf(call)
  ).evaluate(async () => Object.keys(await chrome.storage.local.get()));
  expect(kept.filter((key) => key.includes('photo'))).toEqual([]);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.first);
});

test('when the camera turns and turns back, the photo that is offered is the one for how it is now', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  // Slow enough for the second turn to arrive while the photo for the first one is looked for.
  await panelOf(call)
    .locator('body')
    .evaluate(() => {
      const { local } = chrome.storage;
      const get = local.get.bind(local);
      local.get = async (key: string) => {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        return get(key);
      };
    });
  await see(call, { turned: true });
  await call.waitForTimeout(1_000);
  await see(call, { turned: false });
  await call.waitForTimeout(5_000);
  await expectToSay(call, texts.kept);
});

test('the photo of before is found again when the camera turns back before anybody can vanish', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await see(call, { turned: true });
  await join(call);
  await expectToSay(call, texts.first);
  await see(call, { turned: false });
  await expectToSay(call, texts.kept);
});

test('when the camera turns while they step out, the photo is taken anyway', async ({ call }) => {
  await join(call);
  await expectToSay(call, texts.first);
  await press(call, texts.takePhoto);
  await see(call, { person: false, turned: true });
  await expectToSay(call, texts.isEmpty);
  await see(call, { person: true });
  await press(call, texts.empty);
  await expectToSay(call, texts.looking);
  await call.waitForTimeout(3_000);
  await expectToSay(call, texts.looking);
});

test('an answer to a panel that is not there anymore is not for the next one', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await press(call, texts.seePhoto);
  await inQuestion(call, 'document.title');
  // As a script of the page can do, to get an answer for a photo that nobody saw.
  await call.evaluate((failed) => {
    window.postMessage(failed, location.origin);
  }, STOP);
  await expectToSay(call, texts.failed);
  await join(call);
  await expectToSay(call, texts.kept);
  await inQuestion(call, SAME);
  await call.waitForTimeout(4_000);
  await expectToSay(call, texts.kept);
});

test('who presses many times in a row did not read the question about the photo', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  // As in a game of a page that wants the clicks: the question opens under the pointer.
  await press(call, texts.seePhoto);
  await inQuestion(
    call,
    `new Promise((resolve) => {
      let left = 30;
      const timer = setInterval(() => {
        document.querySelector('.main').click();
        if (--left === 0) resolve(clearInterval(timer));
      }, 100);
    })`,
  );
  await expectToSay(call, texts.kept);
  await inQuestion(call, SAME);
  await expectToSay(call, texts.looking);
});

test('when the question about the photo cannot be asked, another one can be taken', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  // As in a window without the buttons of the extensions.
  await panelOf(call)
    .locator('body')
    .evaluate(() => {
      const { action } = chrome as unknown as { action: { openPopup: () => Promise<void> } };
      action.openPopup = () => Promise.reject(new Error('No window'));
    });
  await press(call, texts.seePhoto);
  await expectToSay(call, texts.cannotAsk);
  await see(call, { person: false });
  await press(call, texts.retake);
  await expectToSay(call, texts.isEmpty);
});

test('asking twice for the question about the photo is asking once', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  await panelOf(call)
    .getByRole('button', { name: texts.seePhoto })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await call.waitForTimeout(1_000);
  // And slowly, with the window already there.
  await panelOf(call).getByRole('button', { name: texts.seePhoto }).dispatchEvent('click');
  await call.waitForTimeout(1_000);
  await expectToSay(call, texts.kept);
  await inQuestion(call, SAME);
  await expectToSay(call, texts.looking);
});

test('when the panel goes away as it asks, the button of the extension still shows it', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.kept);
  await panelOf(call)
    .getByRole('button', { name: texts.seePhoto })
    .evaluate((button: HTMLButtonElement) => {
      const { action } = chrome;
      const open = action.openPopup.bind(action);
      action.openPopup = () => {
        void open();
        location.replace('about:blank');
        return new Promise(() => undefined);
      };
      button.click();
    });
  await inQuestion(call, 'document.title');
  const [extension] = call.context().serviceWorkers();
  // Without another page there, it tells the panel that it was pressed.
  await expect
    .poll(() =>
      extension?.evaluate(async () => {
        const { tabs, action } = chrome as unknown as {
          tabs: { query: (which: object) => Promise<{ id: number }[]> };
          action: { getPopup: (of: { tabId?: number | undefined }) => Promise<string> };
        };
        const [tab] = await tabs.query({ active: true });
        return action.getPopup({ tabId: tab?.id });
      }),
    )
    .toBe('');
});

/** Where the script of the extension runs inside of the page of the call. */
async function scriptsIn(call: Page) {
  const browser = await call.context().newCDPSession(call);
  const scripts = new Set<number>();
  browser.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin.startsWith('chrome-extension:')) scripts.add(context.id);
  });
  browser.on('Runtime.executionContextDestroyed', ({ executionContextId }) => {
    scripts.delete(executionContextId);
  });
  await browser.send('Runtime.enable');
  /** The answers, one from each. */
  return async (expression: string): Promise<unknown[]> => {
    expect(scripts.size).toBeGreaterThan(0);
    const answers = [...scripts].map(async (contextId) => {
      const how = { contextId, awaitPromise: true, returnByValue: true, expression };
      const { result } = await browser.send('Runtime.evaluate', how);
      return result.value as unknown;
    });
    return Promise.all(answers);
  };
}

test('the page of the call cannot read the photo, not even with the script that is in it', async ({
  call,
}) => {
  const ask = await scriptsIn(call);
  await getReady(call);
  const answers = await ask('chrome.storage.local.get().then(() => "The photo", String)');
  for (const answer of answers) expect(answer).toContain('not allowed');
});

test('the page of the call cannot answer about the photo, not even with that script', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  const ask = await scriptsIn(call);
  await join(call);
  await press(call, texts.seePhoto);
  const question = await inQuestion(
    call,
    'JSON.parse(decodeURIComponent(location.search.slice(1)))',
  );
  expect(question).toHaveProperty('tab');
  const answer = JSON.stringify({ ...(question as object), isSame: true });
  await ask(`chrome.runtime.sendMessage(${answer}).then(String, String)`);
  await call.evaluate((answer) => {
    document.querySelector('iframe')?.contentWindow?.postMessage(JSON.parse(answer), '*');
  }, answer);
  await call.waitForTimeout(2_000);
  await expectToSay(call, texts.kept);
  await inQuestion(call, SAME);
  await expectToSay(call, texts.looking);
});

test('nobody vanishes while they take another photo', async ({ call }) => {
  await getReady(call);
  await press(call, texts.retake);
  await expectToSay(call, texts.stepOut);
  await see(call, { seal: true });
  // Longer than what the seal needs, and until the photo is there.
  for (let i = 0; i < 15; i++) {
    expect(isFace(await colourAt(call, 640, 190))).toBe(true);
    await call.waitForTimeout(300);
  }
  await expectToSay(call, texts.isEmpty);
  await expectFace(call, true);
});

test('when the picture turns it asks for another photo, and shows nobody who is gone', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await see(call, { seal: false, turned: true });
  await call.waitForTimeout(3_000);
  await expectToSay(call, texts.gone);
  await expectFace(call, false);
  await see(call, { seal: true });
  await expectToSay(call, texts.turned);
  // There is no room to show them with, so they are seen.
  await expect
    .poll(() =>
      call.evaluate(() => {
        const others = document.querySelector<HTMLVideoElement>('#others');
        return (others?.videoWidth ?? 0) < (others?.videoHeight ?? 0);
      }),
    )
    .toBe(true);
});

test('the panel can be hidden, and shown with the button of the extension', async ({ call }) => {
  await pressButton(call);
  await expectToSay(call, texts.noCamera);
  await join(call);
  await expectToSay(call, texts.first);
  await expect(call.locator('iframe')).toHaveCount(1);
  await press(call, texts.hide);
  await expect(call.locator('iframe')).toBeHidden();
  await pressButton(call);
  await expectToSay(call, texts.first);
});

test('they can film how they leave, with its sound, and save it', async ({ call }) => {
  // Each look at the film reads it from far behind, and on a busy computer it can take more than what the others have.
  test.setTimeout(180_000);
  await getReady(call);
  await press(call, texts.film);
  await expect(panelOf(call).getByRole('button', { name: texts.stopFilm })).toBeVisible({
    timeout: 30_000,
  });
  // What it sees first is them, and what it sees last is their room. Until they leave there is no sound, and that is part of
  // the film too.
  await call.waitForTimeout(6_000);
  await vanish(call);
  await see(call, { seal: false });
  await call.waitForTimeout(3_000);
  await press(call, texts.stopFilm);
  // As many times as they want, and pressing it twice does not start another one.
  for (let i = 0; i < 2; i++) {
    const again = call.waitForEvent('download');
    await press(call, texts.saveFilm);
    await again;
  }
  const saved = call.waitForEvent('download');
  await press(call, texts.saveFilm);
  const file = await saved;
  // What follows needs to know how long it is, and a WebM of Chrome does not say it.
  expect(file.suggestedFilename()).toBe('vamoose.mp4');
  await expect(panelOf(call).getByRole('button', { name: texts.film })).toBeVisible();
  const given = { film: readFileSync(await file.path()).toString('base64'), skin: SKIN };
  const { size, left, last, heard } = await call.evaluate(async ({ film, skin }) => {
    const data = await (await fetch(`data:video/mp4;base64,${film}`)).blob();
    const video = document.createElement('video');
    video.muted = true;
    video.src = URL.createObjectURL(data);
    await new Promise((resolve) => (video.onloadeddata = resolve));
    const look = async (at: number) => {
      video.currentTime = at;
      await new Promise((resolve) => (video.onseeked = resolve));
      const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
      pencil?.drawImage(video, 0, 0, 1280, 720);
      return [...(pencil?.getImageData(640, 190, 1, 1).data.subarray(0, 3) ?? [])];
    };
    const sound = await new AudioContext().decodeAudioData(await data.arrayBuffer());
    const isSeen = async (at: number) => {
      const colour = await look(at);
      return skin.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 30);
    };
    // Not in larger steps: a log that falls through the smoke has almost the colour of a face.
    let left = 0.1;
    while (left < video.duration - 0.3 && (await isSeen(left))) left += 0.25;
    return {
      size: [video.videoWidth, video.videoHeight],
      left,
      last: await look(video.duration - 0.3),
      heard: sound.getChannelData(0).findIndex((one) => Math.abs(one) > 0.05) / sound.sampleRate,
    };
  }, given);
  expect(size).toEqual([1280, 720]);
  expect(isFace(last), String(last)).toBe(false);
  // They are seen for all of the time before they leave, and the smoke is heard when it covers them.
  expect(left).toBeGreaterThan(5);
  // On a slow computer each picture is late. A sound that is not kept in its place is at the very beginning.
  expect(Math.abs(heard - left)).toBeLessThan(2.5);
});

test('it can be turned off for every call, and on again', async ({ call }) => {
  await getReady(call);
  const badge = async () =>
    (await extensionOf(call)).evaluate(() =>
      (
        chrome as unknown as { action: { getBadgeText: (of: object) => Promise<string> } }
      ).action.getBadgeText({}),
    );
  await press(call, texts.turnOff);
  await expect(call.locator('iframe')).toHaveCount(0);
  await expect.poll(badge).toBe('OFF');
  await expectFace(call, true);
  // The next call opens the camera, and nothing is asked.
  await call.reload();
  await join(call);
  await expectFace(call, true);
  await expect(call.locator('iframe')).toHaveCount(0);
  await pressButton(call);
  await expectToSay(call, texts.kept);
  await expect.poll(badge).toBe('');
  await expect(call.locator('iframe')).toHaveCount(1);
});

test('whoever is gone in one call stays gone when all is turned off in another', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await see(call, { seal: false });
  const other = await turnOffInAnother(call);
  // More than enough for the first one to hear it.
  await call.waitForTimeout(2_000);
  await expectFace(call, false);
  await press(call, texts.comeBack);
  await expectFaceAtOnce(call);
  await expect(call.locator('iframe')).toHaveCount(0);

  // Turning it on in one call does not start it in the others, and their button does.
  await other.bringToFront();
  await pressButton(other);
  await expectToSay(other, texts.kept);
  await expect(call.locator('iframe')).toHaveCount(0);
  await call.bringToFront();
  await pressButton(call);
  await expectToSay(call, texts.kept);
});

test('if the camera turned while they were gone, all is off when they come back', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await see(call, { seal: false, turned: true });
  await turnOffInAnother(call);
  await press(call, texts.comeBack);
  await expect(call.locator('iframe')).toHaveCount(0);
  await expect
    .poll(() =>
      call.evaluate(() => {
        const others = document.querySelector<HTMLVideoElement>('#others');
        return (others?.videoWidth ?? 0) < (others?.videoHeight ?? 0);
      }),
    )
    .toBe(true);
});

test('if the engine fails when all is off, starting again turns it on', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await turnOffInAnother(call);
  await failEngine(call);
  await expectToSay(call, texts.failed);
  await expectFaceAtOnce(call);
  await press(call, texts.again);
  await expectToSay(call, texts.kept);
});

test('while it is off, nothing looks at the camera', async ({ call }) => {
  await join(call);
  await expectToSay(call, texts.first);
  await press(call, texts.turnOff);
  await expect(call.locator('iframe')).toHaveCount(0);
  await slowDownStorage(call);
  await call.reload();
  await call.evaluate(() => {
    VideoFrame.prototype.copyTo = () => {
      document.body.dataset['read'] = 'yes';
      return Promise.reject(new Error('Nobody should look'));
    };
  });
  await join(call);
  await expect(call.locator('iframe')).toHaveCount(1);
  await expect(call.locator('iframe')).toHaveCount(0, { timeout: 15_000 });
  await expect(call.locator('body')).not.toHaveAttribute('data-read');
});

test('it can be turned on while the panel still finds out that it is off', async ({ call }) => {
  await join(call);
  await press(call, texts.turnOff);
  await expect(call.locator('iframe')).toHaveCount(0);
  await slowDownStorage(call);
  await call.reload();
  await join(call);
  await expect(call.locator('iframe')).toHaveCount(1);
  await pressButton(call);
  await expectToSay(call, texts.first);
  await expect(call.locator('iframe')).toBeVisible();

  // And with the camera off by then, it is not left without a size.
  await press(call, texts.turnOff);
  await expect(call.locator('iframe')).toHaveCount(0);
  await call.reload();
  await call.evaluate(async () => {
    const camera = await window.join();
    for (const track of camera.getTracks()) track.stop();
  });
  await expect(call.locator('iframe')).toHaveCount(1);
  await pressButton(call);
  await expectToSay(call, texts.noCamera);
  await expect(call.locator('iframe')).toBeVisible();
});

test('when the engine stops before the panel knows if it is off, another camera starts again', async ({
  call,
}) => {
  await slowDownStorage(call);
  await call.reload();
  await join(call);
  await expect.poll(() => call.workers().some((one) => one.url().includes('engine'))).toBe(true);
  // By now the page gave its camera to the panel.
  await call.waitForTimeout(500);
  await failEngine(call);
  await expectToSay(call, texts.failed);
  await call.waitForTimeout(4_000);
  await call.evaluate(() => document.querySelector('iframe')?.setAttribute('id', 'first'));
  await join(call);
  await expect(call.locator('#first')).toHaveCount(0);
  await expectToSay(call, texts.first);
});

test('when it is turned on without a camera, it asks for one', async ({ call }) => {
  await join(call);
  await press(call, texts.turnOff);
  await expect(call.locator('iframe')).toHaveCount(0);
  await call.evaluate(() => {
    for (const track of window.call.getVideoTracks()) track.stop();
  });
  await pressButton(call);
  await expectToSay(call, texts.noCamera);
});

test.describe('without its models', () => {
  test.use({ without: '.onnx' });

  test('it says that it stopped, also to who hid the panel, and the call goes on', async ({
    call,
  }) => {
    await call.evaluate((failed) => {
      window.addEventListener('message', ({ data }) => {
        if (data === failed) document.body.dataset['failed'] = '';
      });
    }, STOP);
    await join(call);
    await press(call, texts.takePhoto);
    await expectToSay(call, texts.isEmpty);
    // It is hidden just before it fails. On a busy computer the page can know the second thing first.
    await panelOf(call)
      .locator('body')
      .evaluate(() => {
        const page = parent;
        const postMessage = (frame: unknown, to: string) => {
          setTimeout(() => {
            page.postMessage(frame, to);
          }, 3_000);
        };
        Object.assign(window, { parent: { postMessage } });
        for (const button of ['.main', '.hide']) {
          document.querySelector<HTMLButtonElement>(button)?.click();
        }
      });
    // All of it has arrived by then.
    await call.waitForTimeout(6_000);
    await expectToSay(call, texts.failed);
    await expectFace(call, true);
    // As it says, the next camera starts again.
    await join(call);
    await expectToSay(call, texts.kept);
    // The engine said goodbye by itself. Another message could arrive when that camera is there, and stop it.
    await expect(call.locator('body')).not.toHaveAttribute('data-failed');
  });
});

test.describe('without its engine', () => {
  test.use({ without: 'engine.worker' });

  test('it says it, and another camera starts it again', async ({ call }) => {
    await join(call);
    await expectToSay(call, texts.failed);
    await expectFace(call, true);
    await call.evaluate(() => document.querySelector('iframe')?.setAttribute('id', 'first'));
    await join(call);
    await expect(call.locator('#first')).toHaveCount(0);
    await expectToSay(call, texts.failed);
  });
});
