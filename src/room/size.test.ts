import { expect, test } from 'vitest';
import { sizeToCut } from './size';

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
