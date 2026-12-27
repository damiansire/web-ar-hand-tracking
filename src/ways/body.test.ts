import { expect, test } from 'vitest';
import { boxOf, findBody } from './body';

/** A small picture where only these squares have somebody, as opaque as they say. */
function picture(columns: number, rows: number, seen: readonly [number, number, number][]) {
  const rgba = new Uint8ClampedArray(columns * rows * 4);
  for (const [x, y, opacity] of seen) rgba[(y * columns + x) * 4 + 3] = opacity;
  return rgba;
}

test('finds the squares with somebody, in heights of the picture', () => {
  const body = findBody(picture(16, 10, [[4, 5, 255]]), 16);
  expect(body).toEqual([{ x: 0.45, y: 0.55 }]);
});

test('what the cut leaves around the person is nobody', () => {
  expect(findBody(picture(16, 10, [[4, 5, 40]]), 16)).toEqual([]);
});

test('the box goes from the first to the last square', () => {
  const body = findBody(
    picture(10, 10, [
      [2, 3, 255],
      [7, 9, 255],
    ]),
    10,
  );
  expect(boxOf(body)).toEqual({ left: 0.25, right: 0.75, top: 0.35, bottom: 0.95 });
});
