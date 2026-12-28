import { expect, test } from 'vitest';
import { boxOf, findBody, spread, type Point } from './body';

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

test('the spots are far from each other, and none of the rest is farther than the gap', () => {
  const body = Array.from({ length: 48 * 27 }, (_, i): Point => ({
    x: ((i % 48) + 0.5) / 27,
    y: (Math.floor(i / 48) + 0.5) / 27,
  }));
  const { spots, gap } = spread(body, { x: 0.9, y: 0.5 }, 12);
  expect(spots).toHaveLength(12);
  const far = (a: Point) => Math.min(...spots.map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
  expect(Math.max(...body.map(far))).toBeCloseTo(gap);
});
