import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Round, type Tools } from './round';

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('when it is cut off, the call has its camera and the film does not go on with the sound', () => {
  const camera = { uncover: vi.fn(), hush: vi.fn() };
  const photo = { width: 1280, height: 720, close: vi.fn() } as unknown as ImageBitmap;
  const round = new Round(photo, { camera, cutter: {} } as unknown as Tools, undefined);
  round.close();
  // Who asked for another photo and then turned the camera closes it twice.
  round.close();
  expect(camera.uncover).toHaveBeenCalledOnce();
  expect(camera.hush).toHaveBeenCalledOnce();
});
