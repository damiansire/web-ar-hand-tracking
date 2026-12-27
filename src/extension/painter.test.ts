import { afterEach, expect, test, vi } from 'vitest';
import type { Pencil } from '../room/vanish';
import { Painter } from './painter';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('what the graphics lost is not shown, and after that it is painted without them', async () => {
  let areLost = false;
  const kinds: unknown[] = [];
  vi.stubGlobal('OffscreenCanvas', function () {
    return {
      getContext: (_: string, { willReadFrequently }: CanvasRenderingContext2DSettings) => {
        kinds.push(willReadFrequently);
        return {};
      },
    };
  });
  vi.stubGlobal('VideoFrame', function () {
    return {
      allocationSize: () => 4,
      copyTo: (data: ArrayBuffer) => {
        new Uint8Array(data).fill(areLost ? 0 : 255);
        return Promise.resolve();
      },
      close: vi.fn(),
    };
  });
  const painter = new Painter();
  const draw = vi.fn<(pencil: Pencil) => void>();
  const size = { width: 1, height: 1 };
  expect(await painter.paint(size, draw)).toBeDefined();
  areLost = true;
  expect(await painter.paint(size, draw)).toBeUndefined();
  areLost = false;
  expect(await painter.paint(size, draw)).toBeDefined();
  expect(kinds).toEqual([false, false, true]);
});
