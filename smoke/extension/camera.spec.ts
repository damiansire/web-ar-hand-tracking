import { expect, type Page } from '@playwright/test';
import { test } from './call';

const join = (call: Page, constraints?: MediaStreamConstraints) =>
  call.evaluate(async (constraints) => {
    window.call = await window.join(constraints);
  }, constraints);

const cameraStates = (call: Page) =>
  call.evaluate(() => window.raw.map(({ readyState }) => readyState));

/** Whether a video goes on: what it shows is not what it showed. */
async function expectToMove(call: Page, video: string): Promise<void> {
  const time = () =>
    call.evaluate(
      (video) =>
        document.querySelector<HTMLVideoElement>(video)?.getVideoPlaybackQuality()
          .totalVideoFrames ?? 0,
      video,
    );
  const before = await time();
  await expect.poll(time).toBeGreaterThan(before + 5);
}

test('the call gets the camera through the extension, and does not notice', async ({ call }) => {
  await join(call);
  await expectToMove(call, '#self');
  await expectToMove(call, '#others');
  const { through, camera, audio } = await call.evaluate(() => {
    const describe = (track?: MediaStreamTrack) => ({
      id: track?.id,
      label: track?.label,
      kind: track?.kind,
      settings: track?.getSettings(),
      capabilities: track?.getCapabilities(),
      constraints: track?.getConstraints(),
    });
    return {
      through: describe(window.call.getVideoTracks()[0]),
      camera: describe(window.raw[0]),
      audio: window.call.getAudioTracks().length,
    };
  });
  // Another track, that says the same.
  expect(through.id).not.toBe(camera.id);
  expect({ ...through, id: '' }).toEqual({ ...camera, id: '' });
  expect(through.settings).toMatchObject({ width: 1280, height: 720 });
  expect(audio).toBe(1);
});

test('what goes through is the picture as it was', async ({ call }) => {
  await join(call);
  await expectToMove(call, '#self');
  await call.evaluate(async () => {
    const camera = document.createElement('video');
    camera.id = 'camera';
    camera.muted = true;
    camera.srcObject = new MediaStream(window.raw);
    document.body.append(camera);
    await camera.play();
  });
  const difference = () =>
    call.evaluate(() => {
      const [camera, self] = ['#camera', '#self'].map((video) => {
        const pencil = new OffscreenCanvas(128, 72).getContext('2d');
        const shown = document.querySelector<HTMLVideoElement>(video);
        if (!shown || !pencil) throw new Error('Nothing to look at');
        pencil.drawImage(shown, 0, 0, 128, 72);
        return [...pencil.getImageData(0, 0, 128, 72).data];
      });
      return Math.max(...(camera ?? []).map((part, i) => Math.abs(part - (self?.[i] ?? 0))));
    });
  // One can be a picture behind the other, so not every look finds them in the same one.
  await expect.poll(difference, { intervals: [50] }).toBeLessThanOrEqual(2);
});

test('the camera goes off when nobody uses it, and not before', async ({ call }) => {
  await join(call);
  await call.evaluate(() => {
    const [track] = window.call.getVideoTracks();
    const copyOfAll = window.call.clone();
    const copy = track?.clone();
    track?.stop();
    copy?.stop();
    const self = document.querySelector('video');
    if (self) self.srcObject = copyOfAll;
  });
  await expectToMove(call, '#self');
  expect(await cameraStates(call)).toEqual(['ended', 'live', 'ended']);
  const [states, settings] = await call.evaluate(async () => {
    const self = document.querySelector('video')?.srcObject as MediaStream;
    for (const track of self.getTracks()) track.stop();
    const states = window.raw.map(({ readyState }) => readyState);
    // At once, and larger: a camera that is still in use would give the size that it has.
    window.call = await window.join({ video: { width: 1920, height: 1080 } });
    return [states, window.call.getVideoTracks()[0]?.getSettings()];
  });
  expect(states).toEqual(['ended', 'ended', 'ended']);
  expect(settings).toMatchObject({ width: 1920, height: 1080 });
  await expectToMove(call, '#self');
});

test('the camera goes off when the call forgets it without stopping it', async ({ call }) => {
  await call.evaluate(async () => {
    await navigator.mediaDevices.getUserMedia({ video: true });
  });
  expect(await cameraStates(call)).toEqual(['live']);
  const browser = await call.context().newCDPSession(call);
  await expect
    .poll(
      async () => {
        await browser.send('HeapProfiler.collectGarbage');
        return cameraStates(call);
      },
      { timeout: 20_000 },
    )
    .toEqual(['ended']);
});

test('a copy is that camera too, with its own size', async ({ call }) => {
  await join(call);
  await call.evaluate(async () => {
    const [track] = window.call.getVideoTracks();
    const copyOfAll = window.call.clone();
    const copy = track?.clone();
    await copy?.applyConstraints({ width: 640, height: 360 });
    await copyOfAll.getVideoTracks()[0]?.applyConstraints({ width: 320, height: 180 });
    for (const one of [copy, copyOfAll.getVideoTracks()[0]]) if (one) window.call.addTrack(one);
  });
  const tellAll = () =>
    call.evaluate(() =>
      window.call
        .getVideoTracks()
        .map((track) => [track.label === window.raw[0]?.label, track.getSettings().width]),
    );
  // Who covered their camera is not shown by a copy.
  const isShown = await call.evaluate(() => {
    const [track] = window.call.getVideoTracks();
    if (track) track.enabled = false;
    return window.call.clone().getVideoTracks()[0]?.enabled;
  });
  expect(isShown).toBe(false);
  // The browser says the new size when a picture has it.
  await expect.poll(tellAll).toEqual([
    [true, 1280],
    [true, 640],
    [true, 320],
  ]);
});

test('it is also there when the call is inside another page', async ({ call }) => {
  await call.evaluate(async () => {
    const inside = document.createElement('iframe');
    inside.src = location.href;
    inside.allow = 'camera; microphone';
    document.body.append(inside);
    await new Promise((resolve) => (inside.onload = resolve));
  });
  const inside = call.frames().find((frame) => frame !== call.mainFrame());
  const isThrough = await inside?.evaluate(async () => {
    const [track] = (await window.join()).getVideoTracks();
    return track !== window.raw[0] && track?.label === window.raw[0]?.label;
  });
  expect(isThrough).toBe(true);
});

test('when the camera goes off by itself, the call is told', async ({ call }) => {
  await join(call);
  await expectToMove(call, '#self');
  const ends = await call.evaluate(async () => {
    const [track] = window.call.getVideoTracks();
    const copy = track?.clone();
    let ends = 0;
    for (const one of [track, copy]) one?.addEventListener('ended', () => ends++);
    // For the extension it is the same as unplugging it: there are no more pictures.
    for (const camera of window.raw) camera.stop();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const [late] = window.call.clone().getVideoTracks();
    return { ends, states: [track?.readyState, copy?.readyState, late?.readyState] };
  });
  expect(ends).toEqual({ ends: 2, states: ['ended', 'ended', 'ended'] });
});

test('without video there is nothing to do, and an error is still an error', async ({ call }) => {
  const kinds = await call.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return stream.getTracks().map(({ kind }) => kind);
  });
  expect(kinds).toEqual(['audio']);
  const why = await call.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: 'none' } } }).then(
      () => 'nothing',
      (error: unknown) => (error as Error).name,
    ),
  );
  expect(why).toBe('OverconstrainedError');
});

test('if the extension fails, the call gets its camera as it is', async ({ call }) => {
  await call.addInitScript(() => {
    Object.assign(window, {
      MediaStreamTrackGenerator: () => {
        throw new Error('Not today');
      },
    });
  });
  await call.reload();
  await join(call);
  await expectToMove(call, '#self');
  await expectToMove(call, '#others');
  expect(await call.evaluate(() => window.call.getVideoTracks()[0] === window.raw[0])).toBe(true);
});
