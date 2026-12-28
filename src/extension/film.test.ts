import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Film } from './film';

const { silence, stopTrack } = vi.hoisted(() => ({ silence: vi.fn(), stopTrack: vi.fn() }));
vi.mock('../say/sound', () => ({
  Sounds: vi.fn(function () {
    return { close: silence };
  }),
}));

/** What each picture of the film was made from. */
let filmed: unknown[];

class FakeCanvas {
  readonly drawn: unknown[] = [];
  getContext() {
    return { clearRect: vi.fn(), drawImage: (picture: unknown) => this.drawn.push(picture) };
  }
}

beforeEach(() => {
  filmed = [];
  vi.useFakeTimers();
  vi.stubGlobal('VideoEncoder', { isConfigSupported: () => Promise.resolve({}) });
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('MediaStream', vi.fn());
  vi.stubGlobal(
    'VideoFrame',
    vi.fn(function (source: unknown) {
      filmed.push(source);
    }),
  );
  vi.stubGlobal(
    'MediaStreamTrackGenerator',
    vi.fn(function () {
      return {
        stop: stopTrack,
        writable: { getWriter: () => ({ desiredSize: 1, write: () => Promise.resolve() }) },
      };
    }),
  );
  vi.stubGlobal(
    'MediaRecorder',
    Object.assign(
      vi.fn(function () {
        return { state: 'recording', start: vi.fn() };
      }),
      { isTypeSupported: () => true },
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** One picture, as Chrome gives it. The size is how it is seen. */
const picture = (width: number, height: number, how: object = {}) =>
  ({
    displayWidth: width,
    displayHeight: height,
    rotation: 0,
    flip: false,
    visibleRect: { width, height },
    ...how,
  }) as unknown as VideoFrame;

test('what has the size of the first picture goes to the film as it is, and the rest is painted', async () => {
  const film = await Film.start();
  const [first, small, last] = [picture(640, 360), picture(320, 240), picture(640, 360)];
  for (const one of [first, small, last]) film.take(one);
  expect(filmed).toEqual([first, expect.any(FakeCanvas), last]);
  expect((filmed[1] as FakeCanvas).drawn).toEqual([small]);
});

test.each([
  { rotation: 180 },
  { rotation: 90, visibleRect: { width: 360, height: 640 } },
  { flip: true },
  { visibleRect: { width: 480, height: 360 } },
])('a camera whose pixels are not as they are seen is painted: %o', async (how) => {
  const film = await Film.start();
  const [camera, room] = [picture(640, 360, how), picture(640, 360)];
  film.take(camera);
  film.take(room);
  expect(filmed).toEqual([expect.any(FakeCanvas), room]);
  expect((filmed[0] as FakeCanvas).drawn).toEqual([camera]);
});

test('when the browser cannot film, nothing is left open in the call', async () => {
  const record = vi.fn(function () {
    const start = () => {
      throw new Error('Not today');
    };
    return { state: 'inactive', start };
  });
  vi.stubGlobal('MediaRecorder', Object.assign(record, { isTypeSupported: () => true }));
  await expect(Film.start()).rejects.toThrow('Not today');
  expect(stopTrack).toHaveBeenCalledOnce();
  expect(silence).toHaveBeenCalledOnce();
});
