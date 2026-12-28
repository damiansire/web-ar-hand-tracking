import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AGAIN, FAILED, UNCOVERED, type Order } from './messages';
import { Veil } from './veil';

/** Only what the veil does with a frame. */
class FakeFrame {
  readonly source: unknown;
  readonly timestamp: number;
  isClosed = false;
  static isReadable = true;

  constructor(source: unknown, { timestamp }: { timestamp: number }) {
    if (source instanceof FakeFrame && source.isClosed) throw new Error('Closed');
    this.source = source;
    this.timestamp = timestamp;
  }

  clone(): FakeFrame {
    return new FakeFrame(this.source, this);
  }

  allocationSize(): number {
    if (!FakeFrame.isReadable) throw new Error('No pixels');
    return 4;
  }

  copyTo(): Promise<object[]> {
    return Promise.resolve([]);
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
  await new Promise((resolve) => setTimeout(resolve, 20));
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

test('an engine that sees nothing does not keep somebody gone, even if it is alive', async () => {
  const veil = new Veil();
  veil.add(camera);
  await say(cover());
  FakeFrame.isReadable = false;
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
  hear({ source: undefined, data: FAILED });
  expect(watch(veil, 1, 33)).toBe(false);
  hear({ source: window, data: FAILED });
  expect(watch(veil, 1, 33)).toBe(true);
  veil.add(camera);
  expect(engine).not.toBe(first);
});

test('it can start again with the camera that is on', async () => {
  const veil = new Veil();
  veil.add(camera);
  const first = engine;
  hear({ source: window, data: FAILED });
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

test('when a camera goes to the call uncovered, the engine is told that they are seen', async () => {
  const veil = new Veil();
  // Before there is an engine there is nobody to tell.
  veil.lose();
  expect(told).toBe(0);
  veil.add(camera);
  await say(cover());
  veil.lose();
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
