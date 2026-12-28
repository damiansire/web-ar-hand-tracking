import { expect, test } from 'vitest';
import { hasSameShape, haveSameRatio, sizeToCut } from './size';

test.each([
  { name: 'a common camera', camera: [1280, 720], cut: [1280, 720] },
  { name: 'a phone, upright', camera: [720, 1280], cut: [720, 1280] },
  { name: 'an old camera', camera: [640, 480], cut: [640, 480] },
  { name: 'more than the model can do in time', camera: [1920, 1080], cut: [1280, 720] },
  { name: 'less than the model needs', camera: [320, 180], cut: [640, 368] },
])('$name is cut at $cut', ({ camera: [width = 0, height = 0], cut }) => {
  const size = sizeToCut({ width, height });
  expect([size.width, size.height]).toEqual(cut);
});

test.each([
  [1280, 720],
  [1920, 1080],
  [640, 480],
  [640, 360],
  [480, 270],
  [320, 180],
  [360, 640],
])('a photo of %i by %i is of that camera', (width, height) => {
  expect(hasSameShape({ width, height }, sizeToCut({ width, height }))).toBe(true);
});

test.each([
  { before: [640, 480], now: [1280, 1024], isSame: false },
  { before: [256, 144], now: [1280, 800], isSame: false },
  { before: [640, 360], now: [1024, 600], isSame: false },
  { before: [1280, 720], now: [424, 240], isSame: true },
  { before: [1280, 720], now: [854, 480], isSame: true },
])('from $before to $now, the shape is the same: $isSame', ({ before, now, isSame }) => {
  const size = ([width = 0, height = 0]: number[]) => ({ width, height });
  expect(haveSameRatio(size(now), size(before))).toBe(isSame);
});

test('a camera that only gets smaller has the same shape, and one that turns has not', () => {
  const photo = { width: 1280, height: 720 };
  expect(hasSameShape({ width: 320, height: 180 }, photo)).toBe(true);
  expect(hasSameShape({ width: 720, height: 1280 }, photo)).toBe(false);
  expect(hasSameShape({ width: 640, height: 480 }, photo)).toBe(false);
  expect(hasSameShape({ width: 640, height: 400 }, photo)).toBe(false);
});
