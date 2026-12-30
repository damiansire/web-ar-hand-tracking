import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AGAIN, STOP, UNCOVERED, type Order } from './messages';
import { Veil } from './veil';

/** A film that starts and ends when the test wants. */
const filming = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  hush: vi.fn(),
  end: vi.fn<(film: Blob) => void>(),
}));

vi.mock('./film', () => ({
  Film: {
    start: () =>
      new Promise((resolve) => {
        filming.start.mockImplementation(() => {
          const made = new Promise<Blob>((end) => filming.end.mockImplementation(end));
          const { stop, hush } = filming;
          resolve({ made, take: vi.fn(), hear: vi.fn(), stop, hush });
        });
      }),
  },
}));

const later = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Only what the veil does with a frame. */
class FakeFrame {
  readonly source: unknown;
  readonly timestamp: number;
  readonly duration: number | undefined;
  isClosed = false;
  static isReadable = true;
  /** Reading it does not end until `unstick` is called, if it is. */
  static isStuck = false;
  static unstick: () => void = () => undefined;

  /** What the camera says of its pixels, as each frame that is a copy of another one. */
  static turned = {};

  constructor(
    source: unknown,
    { timestamp, duration }: { timestamp: number; duration?: number | undefined },
  ) {
    if (source instanceof FakeFrame && source.isClosed) throw new Error('Closed');
    this.source = source;
    this.timestamp = timestamp;
    this.duration = duration;
    Object.assign(this, FakeFrame.turned);
  }

  clone(): FakeFrame {
    return new FakeFrame(this.source, this);
  }

  allocationSize(): number {
    if (!FakeFrame.isReadable) throw new Error('No pixels');
    return 4;
  }

  copyTo(): Promise<object[]> {
    if (!FakeFrame.isStuck) return Promise.resolve([]);
    return new Promise((resolve) => {
      FakeFrame.unstick = () => {
        resolve([]);
      };
    });
  }

  close(): void {
    this.isClosed = true;
  }
}

const camera = { readyState: 'live' } as MediaStreamTrack;
let engine: MessagePort;
/** What the engine hears. */
let heard: unknown[];
/** How many times the panel was told that the call has its camera. */
let told: number;
/** What the page tells the veil. */
let hear: (event: unknown) => void;

beforeEach(() => {
  told = 0;
  FakeFrame.isReadable = true;
  FakeFrame.isStuck = false;
  FakeFrame.turned = {};
  vi.useFakeTimers({ toFake: ['performance'] });
  vi.stubGlobal('VideoFrame', FakeFrame);
  vi.stubGlobal('location', { origin: '' });
  vi.stubGlobal('window', {
    postMessage: (message: string, _: string, [port]: MessagePort[] = []) => {
      if (message === UNCOVERED) told++;
      if (!port) return;
      engine = port;
      heard = [];
      port.onmessage = ({ data }) => heard.push(data);
    },
    addEventListener: (_: string, listener: typeof hear) => {
      hear = listener;
    },
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  engine.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function say(order: Order): Promise<void> {
  engine.postMessage(order);
  await later();
}

const cover = (): Order => ({
  say: 'cover',
  data: new ArrayBuffer(4),
  init: { format: 'RGBX', codedWidth: 1, codedHeight: 1, timestamp: 0 },
});

/** One picture each this many milliseconds. Whether the last one was the camera as it is. */
function watch(veil: Veil, pictures: number, every: number, from = camera): boolean {
  let isCamera = false;
  for (let i = 1; i <= pictures; i++) {
    vi.advanceTimersByTime(every);
    const frame = new FakeFrame('camera', { timestamp: i }) as unknown as VideoFrame;
    const seen = veil.through(frame, from);
    expect(seen.timestamp).toBe(i);
    isCamera = seen === frame;
  }
  return isCamera;
}

test('the camera goes through as it is until it is covered, and after', async () => {
  const veil = new Veil();
  veil.add(camera);
  expect(watch(veil, 3, 33)).toBe(true);
  await say(cover());
  expect(watch(veil, 3, 33)).toBe(false);
  await say({ say: 'uncover' });
  expect(watch(veil, 3, 33)).toBe(true);
});

test('the same cover is another picture each time, or whoever joins then sees nothing', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  for (const timestamp of [1, 2]) {
    const frame = new FakeFrame('camera', { timestamp }) as unknown as VideoFrame;
    // With only another time, Chrome 161 takes it for the same one.
    expect(veil.through(frame, camera)).toMatchObject({ timestamp, duration: 0 });
  }
});

test('an engine that is late does not show who is gone, and one that stopped does', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  // However long its workers take, it says that it is there.
  for (let i = 0; i < 3; i++) {
    expect(watch(veil, 16 * 30, 1000 / 30)).toBe(false);
    await say({ say: 'alive' });
  }
  expect(watch(veil, 16 * 30, 1000 / 30)).toBe(false);
  expect(told).toBe(0);
  expect(watch(veil, 10 * 30, 1000 / 30)).toBe(true);
  // It may never answer again, so the panel is told without it.
  expect(told).toBe(1);
  // If it was only very late, it has to know it too.
  await vi.waitFor(() => {
    expect(heard).toEqual([{ say: 'bye' }]);
  });
});

test.each([
  { how: 'cannot be read', isReadable: false, isStuck: false },
  { how: 'takes for ever to be read', isReadable: true, isStuck: true },
])('a camera that $how does not keep somebody gone', async ({ isReadable, isStuck }) => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  Object.assign(FakeFrame, { isReadable, isStuck });
  await say({ say: 'look' });
  let isCamera = false;
  for (let i = 0; i < 5; i++) {
    expect(isCamera).toBe(false);
    isCamera = watch(veil, 5 * 30, 1000 / 30);
    await say({ say: 'alive' });
  }
  expect(isCamera).toBe(true);
  expect(told).toBe(1);
});

test('a picture that is read after the engine gave up is not for the next one, nor its first word', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say({ say: 'look' });
  FakeFrame.isStuck = true;
  watch(veil, 1, 33);
  await say({ say: 'bye' });
  expect(told).toBe(1);
  veil.add(camera);
  FakeFrame.unstick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(heard).toEqual([]);
  // The new one did not say anything yet, and it can start late.
  watch(veil, 25 * 30, 1000 / 30);
  expect(told).toBe(1);
});

test.each([
  { rotation: 0, flip: true, size: [640, 360] },
  { rotation: 90, flip: false, size: [640, 360] },
  { rotation: 180, flip: false, size: [640, 360] },
])('the engine sees a camera with its pixels turned $rotation degrees as it is', async (how) => {
  const { rotation, flip, size } = how;
  const [displayWidth, displayHeight] = rotation === 90 ? size.toReversed() : size;
  FakeFrame.turned = { displayWidth, displayHeight, rotation, flip, visibleRect: {} };
  const veil = new Veil();
  veil.add(camera);
  await say({ say: 'look' });
  watch(veil, 1, 33);
  // The size is asked for as the pixels are, and Chrome turns it with them.
  const init = { displayWidth: 640, displayHeight: 360, rotation, flip };
  await vi.waitFor(() => {
    expect(heard).toMatchObject([{ init }]);
  });
});

test('an engine that stops before it covers the camera is told too, and one that starts late is not', async () => {
  const veil = new Veil();
  veil.add(camera);
  expect(watch(veil, 60 * 30, 1000 / 30)).toBe(true);
  expect(told).toBe(0);
  await say({ say: 'alive' });
  expect(watch(veil, 25 * 30, 1000 / 30)).toBe(true);
  expect(told).toBe(1);
});

test('some pictures that cannot be read do not show who is gone', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  for (let i = 0; i < 3; i++) {
    FakeFrame.isReadable = false;
    await say({ say: 'look' });
    expect(watch(veil, 15 * 30, 1000 / 30)).toBe(false);
    FakeFrame.isReadable = true;
    await say({ say: 'alive' });
    expect(watch(veil, 1, 33)).toBe(false);
    await say({ say: 'alive' });
  }
  expect(told).toBe(0);
});

test('a computer that slept, or a camera that was off, is not an engine that stopped', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  expect(watch(veil, 3, 3_600_000)).toBe(false);
});

test('when the engine gives up the camera comes back, and another one can start', async () => {
  const veil = new Veil();
  veil.add(camera);
  const first = engine;
  await say(cover());
  await say({ say: 'bye' });
  expect(watch(veil, 1, 33)).toBe(true);
  veil.add(camera);
  expect(engine).not.toBe(first);
  await say(cover());
  expect(watch(veil, 1, 33)).toBe(false);
});

test('when the engine dies without a goodbye the camera comes back, and another one can start', async () => {
  const veil = new Veil();
  veil.add(camera);
  const first = engine;
  await say(cover());
  hear({ source: undefined, data: STOP });
  expect(watch(veil, 1, 33)).toBe(false);
  hear({ source: window, data: STOP });
  expect(watch(veil, 1, 33)).toBe(true);
  veil.add(camera);
  expect(engine).not.toBe(first);
});

test('while the call has a camera as it is nobody can be gone, also if they start again', async () => {
  const veil = new Veil();
  veil.add(camera);
  const first = engine;
  const bare = { readyState: 'live' };
  veil.lose(bare as MediaStreamTrack);
  hear({ source: window, data: AGAIN });
  const second = { readyState: 'live' } as MediaStreamTrack;
  veil.add(second);
  watch(veil, 1, 33, second);
  expect(engine).toBe(first);
  // The call opened that one before it stopped this one.
  bare.readyState = 'ended';
  watch(veil, 1, 33, second);
  expect(engine).not.toBe(first);
  await say({ say: 'alive' });
});

test('it can start again with the camera that is on', async () => {
  const veil = new Veil();
  veil.add(camera);
  const first = engine;
  hear({ source: window, data: STOP });
  hear({ source: window, data: AGAIN });
  expect(engine).not.toBe(first);
  // Without a camera that is on, it waits for the next one.
  const second = engine;
  veil.add({ readyState: 'ended' } as MediaStreamTrack);
  hear({ source: window, data: AGAIN });
  expect(engine).toBe(second);
  // What the first ones were told has to arrive here, and not in another test.
  await say({ say: 'alive' });
});

test('what was filmed when the engine stopped is for the next one', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say({ say: 'film', isOn: true });
  filming.start();
  await later();
  expect(heard).toEqual([{ say: 'filming' }]);
  filming.stop.mockClear();
  hear({ source: window, data: STOP });
  expect(filming.stop).toHaveBeenCalled();
  filming.end(new Blob(['film'], { type: 'video/mp4' }));
  await later();
  // While all is off, the call can open a camera. That engine goes away without a word.
  hear({ source: window, data: AGAIN });
  await later();
  expect(heard).toEqual([]);
  hear({ source: window, data: AGAIN });
  await say({ say: 'look' });
  await later();
  // The goodbye is the last thing that the one before heard.
  expect(heard).toMatchObject([{ say: 'bye' }, { say: 'film', film: { type: 'video/mp4' } }]);
  // Only once.
  hear({ source: window, data: AGAIN });
  await say({ say: 'look' });
  await later();
  expect(heard).toEqual([{ say: 'bye' }]);
});

test('when they are cut off in the middle, the film does not go on with the sound', async () => {
  const veil = new Veil();
  veil.add(camera);
  // Without a film there is nothing to do.
  await say({ say: 'hush' });
  await say({ say: 'film', isOn: true });
  filming.start();
  await later();
  await say({ say: 'loud', way: 'crows', leaving: false });
  expect(filming.hush).not.toHaveBeenCalled();
  await say({ say: 'hush' });
  expect(filming.hush).toHaveBeenCalledOnce();
});

test('nothing is filmed when it was turned off before the film started', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say({ say: 'film', isOn: true });
  hear({ source: window, data: STOP });
  filming.stop.mockClear();
  filming.start();
  await later();
  expect(filming.stop).toHaveBeenCalled();
  hear({ source: window, data: AGAIN });
  await later();
  expect(heard).toEqual([]);
});

test('when a camera goes to the call uncovered, the engine is told that they are seen', async () => {
  const veil = new Veil();
  // Before there is an engine there is nobody to tell.
  veil.lose({ readyState: 'ended' } as MediaStreamTrack);
  expect(told).toBe(0);
  veil.add(camera);
  await say(cover());
  veil.lose({ readyState: 'ended' } as MediaStreamTrack);
  expect(watch(veil, 1, 33)).toBe(true);
  await vi.waitFor(() => {
    expect(heard).toEqual([{ say: 'bye' }]);
  });
});

test('a new camera that stops giving pictures does not leave the engine without pictures', async () => {
  const veil = new Veil();
  veil.add(camera);
  watch(veil, 3, 33);
  const second = { readyState: 'live' } as MediaStreamTrack;
  veil.add(second);
  await say(cover());
  // It gives some, and then it stops. The time that nothing is heard from the engine goes on with the first one.
  expect(watch(veil, 3, 33, second)).toBe(false);
  expect(watch(veil, 25 * 30, 1000 / 30)).toBe(true);
});
