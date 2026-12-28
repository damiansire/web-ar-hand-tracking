import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { capture, glance } from './capture';

const SIZE = { width: 4, height: 2 };
const SMALL = { width: 2, height: 1 };

/** How the camera says that its pixels are, and what the browser knows. */
let picture: { rotation: number | undefined; flip: boolean; format: string };
let knowsFormats: boolean;
let open: number;

class FakeFrame {
  /** As when Chrome makes the size that a call asks for: the pixels are still the ones of the camera. */
  readonly displayWidth = SIZE.width / 2;
  readonly displayHeight = SIZE.height / 2;
  readonly visibleRect = SIZE;
  readonly rotation = picture.rotation;
  readonly flip = picture.flip;
  readonly format = picture.format;

  constructor() {
    open++;
  }

  allocationSize(how: { format: string }): number {
    if (knowsFormats && how.format !== 'RGBA') throw new Error('Not asked');
    return SIZE.width * SIZE.height * 4;
  }

  copyTo(pixels: Uint8ClampedArray): Promise<void> {
    pixels.fill(knowsFormats ? 7 : 0);
    return Promise.resolve();
  }

  close(): void {
    open--;
  }
}

class FakeCanvas {
  getContext() {
    return { drawImage: () => undefined };
  }
}

const make = vi.fn<(from: unknown, how?: object) => Promise<string>>(() => Promise.resolve('made'));
const camera = { videoWidth: SIZE.width, videoHeight: SIZE.height } as HTMLVideoElement;

beforeEach(() => {
  picture = { rotation: 0, flip: false, format: 'I420' };
  knowsFormats = true;
  open = 0;
  make.mockClear();
  vi.stubGlobal('VideoFrame', FakeFrame);
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('createImageBitmap', make);
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;

      constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the picture is copied from memory, and what it was copied from is let go', async () => {
  await glance(camera, SMALL);
  await capture(camera, SMALL);
  const from = { data: new Uint8ClampedArray(32).fill(7), ...SIZE };
  const how = { resizeWidth: 2, resizeHeight: 1 };
  expect(make.mock.calls).toEqual([
    [from, how],
    [from, how],
  ]);
  expect(open).toBe(0);
});

test('a picture of a call is already in memory, so it is copied in any format', async () => {
  picture.format = 'NV12';
  const { width: displayWidth, height: displayHeight } = SIZE;
  await glance({ displayWidth, displayHeight } as VideoFrame, SMALL);
  expect(make.mock.calls[0]?.[0]).toMatchObject(SIZE);
});

test.each([
  ['cannot be asked for the format, and would give other colours', () => (knowsFormats = false)],
  ['does not say how the pixels are turned', () => (picture.rotation = undefined)],
  ['says that the pixels are turned', () => (picture.rotation = 90)],
  ['says that the pixels are the other way around', () => (picture.flip = true)],
  ['keeps the picture in the graphics card', () => (picture.format = 'NV12')],
  ['has no frames', () => vi.stubGlobal('VideoFrame', undefined)],
])('when the browser %s, it is asked for the picture as before', async (_, change) => {
  change();
  await glance(camera, SMALL);
  expect(make.mock.calls[0]?.[0]).toBe(camera);
  await capture(camera, SMALL);
  expect(make.mock.calls[1]?.[0]).toBeInstanceOf(FakeCanvas);
  expect(open).toBe(0);
});
