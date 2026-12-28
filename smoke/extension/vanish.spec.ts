import { readFileSync } from 'node:fs';
import { expect, type FrameLocator, type Page, type Worker } from '@playwright/test';
import { FAILED } from '../../src/extension/messages';
import { TEXTS } from '../../src/extension/texts';
import { see, SKIN } from '../drawn-camera';
import { test } from './call';

const texts = TEXTS.en;

test.use({ isDrawn: true, locale: 'en' });
test.slow();

const panelOf = (call: Page): FrameLocator => call.frameLocator('iframe');

async function press(call: Page, name: string): Promise<void> {
  const button = panelOf(call).getByRole('button', { name });
  await button.waitFor();
  // As fast as a person at most: right after the panel grows, Chrome still gives its clicks to the page behind it.
  await call.waitForTimeout(500);
  await button.click();
}

/** It counts once the panel was seen for a while, and a slow computer needs longer to know it. */
const pressSame = (call: Page) =>
  expect(async () => {
    await press(call, texts.same);
    const same = panelOf(call).getByRole('button', { name: texts.same });
    await expect(same).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });

const expectToSay = (call: Page, text: string) =>
  expect(panelOf(call).getByText(text)).toBeVisible({ timeout: 30_000 });

const join = (call: Page) =>
  call.evaluate(async () => {
    window.call = await window.join();
  });

/** The colour of one place of the picture that arrives to the others, through a connection as the one of a call. */
const colourAt = (call: Page, x: number, y: number) =>
  call.evaluate(
    ([x, y]) => {
      const others = document.querySelector<HTMLVideoElement>('#others');
      const pencil = new OffscreenCanvas(1280, 720).getContext('2d');
      if (!others || !pencil) throw new Error('Nothing arrives');
      pencil.drawImage(others, 0, 0, 1280, 720);
      return [...pencil.getImageData(x, y, 1, 1).data.subarray(0, 3)];
    },
    [x, y] as const,
  );

const isFace = (colour: readonly number[]) =>
  SKIN.every((part, i) => Math.abs(part - (colour[i] ?? 0)) < 30);

/** On a busy computer, what is sent can take some seconds to arrive. */
const expectFace = (call: Page, isThere: boolean) =>
  expect
    .poll(async () => isFace(await colourAt(call, 640, 190)), { timeout: 15_000 })
    .toBe(isThere);

/** What they wear is blue, and what is behind the log too. */
const expectLog = (call: Page) =>
  expect
    .poll(async () => {
      const [, green = 0, blue = 0] = await colourAt(call, 640, 480);
      return green > blue;
    })
    .toBe(true);

/** Opens the camera, takes the photo of the room, and waits until the seal is looked for. */
async function getReady(call: Page): Promise<void> {
  await join(call);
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
  await expectFace(call, true);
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
  await expectFace(call, true);
  await call.waitForTimeout(1_000);
  await expectFace(call, true);
});

test('they can break up into crows, also in the next call', async ({ call }) => {
  await getReady(call);
  await panelOf(call).getByText(texts.ways.crows).click();
  /** The window of the room, which is almost white, is seen red. */
  const expectRed = () =>
    expect
      .poll(
        async () => {
          const [red = 0, green = 0] = await colourAt(call, 200, 200);
          return red > green * 1.8;
        },
        { intervals: [50], timeout: 30_000 },
      )
      .toBe(true);
  await see(call, { seal: true });
  await expectRed();
  await expectToSay(call, texts.gone);
  await expectFace(call, false);
  await see(call, { seal: false });
  await press(call, texts.comeBack);
  await expectRed();
  await expectToSay(call, texts.back);
  await expectFace(call, true);

  await call.reload();
  await join(call);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  const crows = panelOf(call).getByRole('radio', { name: texts.ways.crows });
  await expect(crows).toBeChecked();
  await see(call, { seal: true });
  await expectRed();
  await expectFace(call, false);
});

test('a spiral can swallow them', async ({ call }) => {
  await getReady(call);
  await panelOf(call).getByText(texts.ways.spiral).click();
  await see(call, { seal: true });
  await expectToSay(call, texts.gone);
  await expectFace(call, false);
  await see(call, { seal: false });
  // The room is still again, and nothing is left of it: neither a log nor the hole.
  await expect
    .poll(async () => {
      const [red = 0, green = 0, blue = 0] = await colourAt(call, 640, 190);
      return Math.abs(red - 141) + Math.abs(green - 151) + Math.abs(blue - 165);
    })
    .toBeLessThan(30);
  await press(call, texts.comeBack);
  await expectToSay(call, texts.back);
  await expectFace(call, true);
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
  await expectFace(call, true);
});

test('when the engine fails while they are gone, they know that they are seen', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  const engine = call.workers().find((worker) => worker.url().includes('engine.worker'));
  if (!engine) throw new Error('No engine');
  await engine.evaluate(() => {
    setTimeout(() => {
      throw new Error('Not today');
    });
  });
  await expectToSay(call, texts.failed);
  await expectFace(call, true);
  // With the camera that is on, and the photo that was kept.
  await press(call, texts.again);
  await expectToSay(call, texts.isSame);
});

test('when the engine hangs while they are gone, they know that they are seen', async ({
  call,
}) => {
  await getReady(call);
  await vanish(call);
  await press(call, texts.hide);
  const engine = call.workers().find((worker) => worker.url().includes('engine.worker'));
  if (!engine) throw new Error('No engine');
  await engine.evaluate(() => {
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
  await join(call);
  await expectFace(call, true);
  await expectToSay(call, texts.failed);
});

test('when the panel goes away, the call gets its camera', async ({ call }) => {
  await getReady(call);
  await vanish(call);
  await call.evaluate(() => {
    document.querySelector('iframe')?.remove();
  });
  // It could be only late: for a while, who is gone is not shown.
  await call.waitForTimeout(5_000);
  await expectFace(call, false);
  await expect
    .poll(async () => isFace(await colourAt(call, 640, 190)), { timeout: 40_000 })
    .toBe(true);
  // The next camera starts again, with the photo that was kept.
  await see(call, { seal: false });
  await join(call);
  await expectToSay(call, texts.isSame);
});

test('the photo is kept for the next call, and can be taken again', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.isSame);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  await vanish(call);
  await press(call, texts.comeBack);
  await expectToSay(call, texts.back);
  await see(call, { seal: false, person: false });
  await press(call, texts.retake);
  await expectToSay(call, texts.isEmpty);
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
  await expectToSay(call, texts.isSame);
  await pressSame(call);
  await expectToSay(call, texts.looking);
  await see(call, { turned: true });
  await expectToSay(call, texts.isSame);
  await pressSame(call);
  await expectToSay(call, texts.looking);
});

test('the photo can be deleted', async ({ call }) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.isSame);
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

test('a click on a panel that nobody sees does not use the photo of another day', async ({
  call,
}) => {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.isSame);
  const same = panelOf(call).getByRole('button', { name: texts.same });
  // As a page would do that wants the click: what the person sees is not the question, and the button is under it.
  const tricks = [
    'iframe { opacity: 0.01 !important }',
    'html::after { content: "Join now"; position: fixed; inset: 0; z-index: 2147483647; background: white; pointer-events: none }',
    'iframe { top: -110px !important }',
    'iframe { clip-path: inset(60% 0 0 0) }',
    // All of it is in sight, and nobody can read it.
    'iframe { zoom: 0.2 }',
    'iframe { width: 180px !important }',
  ];
  await same.evaluate((button) => {
    button.addEventListener('click', () => {
      button.dataset['clicks'] = String(Number(button.dataset['clicks'] ?? 0) + 1);
    });
  });
  const countClicks = () => same.evaluate((button) => Number(button.dataset['clicks'] ?? 0));
  for (const trick of tricks) {
    const style = await call.addStyleTag({ content: trick });
    const before = await countClicks();
    // Until it arrives: while the panel changes its size, Chrome gives some clicks to the page behind it.
    await expect(async () => {
      await call.waitForTimeout(1_000);
      const frame = await call.locator('iframe').boundingBox();
      if (!frame) throw new Error('No panel');
      const at = await same.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2, whole: innerWidth };
      });
      const scale = frame.width / at.whole;
      await call.mouse.move(0, 0);
      await call.mouse.click(frame.x + at.x * scale, frame.y + at.y * scale);
      expect(await countClicks()).toBeGreaterThan(before);
    }).toPass({ timeout: 30_000 });
    await call.waitForTimeout(500);
    await expect(same, trick).toBeVisible();
    await expectToSay(call, texts.covered);
    await style.evaluate((style) => {
      (style as HTMLStyleElement).remove();
    });
  }
  await pressSame(call);
  await expectToSay(call, texts.looking);
});

/** Leaves the pointer somewhere, moves the button under it as a page would do that wants the click, and presses. */
async function stealClick(call: Page, from: () => Promise<{ x: number; y: number }>) {
  await getReady(call);
  await call.reload();
  await join(call);
  await expectToSay(call, texts.isSame);
  const same = panelOf(call).getByRole('button', { name: texts.same });
  await same.evaluate((button) => {
    button.addEventListener('click', () => (button.dataset['clicked'] = ''));
  });
  const pointer = await from();
  await call.mouse.move(pointer.x, pointer.y);
  // The panel is in sight, whole, and nothing hides it.
  await call.waitForTimeout(3_000);
  // From here on no time passes in it, or a slow computer would give the person time to read.
  await same.evaluate(() => {
    const now = performance.now();
    performance.now = () => now;
  });
  const box = await same.boundingBox();
  if (!box) throw new Error('No button');
  const [x, y] = [pointer.x - box.x - box.width / 2, pointer.y - box.y - box.height / 2];
  await call.addStyleTag({ content: `iframe { translate: ${String(x)}px ${String(y)}px }` });
  await expect(async () => {
    await call.waitForTimeout(200);
    await call.mouse.down();
    await call.mouse.up();
    await expect(same).toHaveAttribute('data-clicked', '', { timeout: 500 });
  }).toPass({ timeout: 30_000 });
  await expectToSay(call, texts.early);
  await expect(same).toBeVisible();
  await same.evaluate(() => Reflect.deleteProperty(performance, 'now'));
  await pressSame(call);
  await expectToSay(call, texts.looking);
}

test('a click that was for the page does not use the photo of another day', async ({ call }) => {
  await stealClick(call, () => Promise.resolve({ x: 900, y: 600 }));
});

test('a click that was for another button of the panel does not use it either', async ({
  call,
}) => {
  await stealClick(call, async () => {
    // The one next to it: the panel barely moves, and all of it stays in sight.
    const box = await panelOf(call).getByRole('button', { name: texts.retake }).boundingBox();
    if (!box) throw new Error('No button');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
});

test('the page of the call cannot read the photo, not even with the script that is in it', async ({
  call,
}) => {
  const browser = await call.context().newCDPSession(call);
  const scripts = new Set<number>();
  browser.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin.startsWith('chrome-extension:')) scripts.add(context.id);
  });
  browser.on('Runtime.executionContextDestroyed', ({ executionContextId }) => {
    scripts.delete(executionContextId);
  });
  await browser.send('Runtime.enable');
  await getReady(call);
  expect(scripts.size).toBeGreaterThan(0);
  for (const contextId of scripts) {
    const { result } = await browser.send('Runtime.evaluate', {
      contextId,
      awaitPromise: true,
      returnByValue: true,
      expression: 'chrome.storage.local.get().then(() => "The photo", String)',
    });
    expect(result.value).toContain('not allowed');
  }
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
  await getReady(call);
  await press(call, texts.film);
  await expect(panelOf(call).getByRole('button', { name: texts.stopFilm })).toBeVisible({
    timeout: 30_000,
  });
  // What it sees first is them, and what it sees last is their room.
  await call.waitForTimeout(1_000);
  await vanish(call);
  await see(call, { seal: false });
  await call.waitForTimeout(3_000);
  await press(call, texts.stopFilm);
  const saved = call.waitForEvent('download');
  await press(call, texts.saveFilm);
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^vanish\.(mp4|webm)$/);
  await expect(panelOf(call).getByRole('button', { name: texts.film })).toBeVisible();
  const film = readFileSync(await file.path()).toString('base64');
  const { size, first, last, loudest } = await call.evaluate(async (film) => {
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
    return {
      size: [video.videoWidth, video.videoHeight],
      first: await look(0.1),
      last: await look(video.duration - 0.3),
      loudest: sound.getChannelData(0).reduce((most, one) => Math.max(most, Math.abs(one)), 0),
    };
  }, film);
  expect(size).toEqual([1280, 720]);
  expect(isFace(first), String(first)).toBe(true);
  expect(isFace(last), String(last)).toBe(false);
  expect(loudest).toBeGreaterThan(0.05);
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
  await expectToSay(call, texts.isSame);
  await expect.poll(badge).toBe('');
  await expect(call.locator('iframe')).toHaveCount(1);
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
    }, FAILED);
    await join(call);
    await press(call, texts.takePhoto);
    await expectToSay(call, texts.isEmpty);
    // At the same time, because it fails at once.
    await panelOf(call)
      .locator('body')
      .evaluate(() => {
        for (const button of ['.main', '.hide']) {
          document.querySelector<HTMLButtonElement>(button)?.click();
        }
      });
    await expectToSay(call, texts.failed);
    await expectFace(call, true);
    // As it says, the next camera starts again.
    await join(call);
    await expectToSay(call, texts.isSame);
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
