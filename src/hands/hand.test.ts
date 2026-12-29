import { expect, test } from 'vitest';
import { readHand, type Deep, type Points } from './hand';

/**
 * A hand with the fingers up, the wrist in 0, 0 and a palm of length 1. `reach` is how far the tip of each
 * finger is from the wrist, thumb first; the middle joint of a finger is always at 1.5.
 */
function hand(reach: readonly number[]): Deep[] {
  const points: Deep[] = [{ x: 0, y: 0, z: 0 }];
  reach.forEach((tip, finger) => {
    const lean = (finger - 2) * 0.2;
    for (const far of [1, 1.5, (1.5 + tip) / 2, tip]) {
      points.push({ x: Math.sin(lean) * far, y: -Math.cos(lean) * far, z: 0 });
    }
  });
  return points;
}

const OPEN = hand([1.9, 2, 2, 2, 2]);
const FIST = hand([1.2, 1, 1, 1, 1]);

function read(points: Partial<Points>, width = 1000, height = 500) {
  return readHand({ seen: OPEN, body: OPEN, right: 1, ...points }, width, height);
}

/** The same points in another place of the picture, `size` pixels long. */
function put(points: readonly Deep[], x: number, y: number, size: number) {
  return points.map((point) => ({ x: x + point.x * size, y: y + point.y * size }));
}

/** The same body, seen from its side: the fingers point at the camera. */
function lying(points: readonly Deep[]): Deep[] {
  return points.map(({ x, y, z }) => ({ x, y: z, z: y }));
}

test('a hand is open with the four fingers stretched, and closed with the four bent', () => {
  expect(read({ body: OPEN }).shape).toBe('open');
  expect(read({ body: FIST }).shape).toBe('closed');
});

test('with one finger that does something else, it is neither', () => {
  expect(read({ body: hand([1.9, 2, 2, 2, 1]) }).shape).toBe('neither');
  expect(read({ body: hand([1.2, 2, 1, 1, 1]) }).shape).toBe('neither');
  expect(read({ body: hand([1.9, 1.5, 1.5, 1.5, 1.5]) }).shape).toBe('neither');
});

test('the thumb does not count: it is out in some fists', () => {
  expect(read({ body: hand([2, 1, 1, 1, 1]) }).shape).toBe('closed');
  expect(read({ body: hand([1, 2, 2, 2, 2]) }).shape).toBe('open');
});

test('it is as open when it points at the camera, even if it looks short in the picture', () => {
  const seen = lying(OPEN).map(({ x, y }) => ({ x, y }));
  expect(read({ seen, body: lying(OPEN) }).shape).toBe('open');
  expect(read({ seen, body: lying(FIST) }).shape).toBe('closed');
});

test('says which hand it is only when the model is sure', () => {
  expect(read({ right: 0.97 }).side).toBe('right');
  expect(read({ right: 0.03 }).side).toBe('left');
  expect(read({ right: 0.6 }).side).toBeUndefined();
  expect(read({ right: 0.4 }).side).toBeUndefined();
});

test('the palm is between the wrist and the knuckles, in parts of the picture', () => {
  const { palm } = read({ seen: put(OPEN, 300, 400, 100) });
  expect(palm.x).toBeCloseTo(0.3, 1);
  expect(palm.y * 500).toBeGreaterThan(300);
  expect(palm.y * 500).toBeLessThan(400);
  expect(palm.size).toBeCloseTo(0.1);
});

test('the palm is as large in a fist as in an open hand, and twice as large at half the way', () => {
  const near = read({ seen: put(OPEN, 300, 400, 200) }).palm;
  const far = read({ seen: put(OPEN, 300, 400, 100) }).palm;
  const fist = read({ seen: put(FIST, 300, 400, 100) }).palm;
  expect(near.size).toBeCloseTo(far.size * 2);
  expect(fist).toEqual(far);
});

test('a palm that leans to the camera is measured by how wide it is', () => {
  const flat = put(OPEN, 300, 400, 100);
  const leaning = flat.map(({ x, y }) => ({ x, y: 400 + (y - 400) * 0.2 }));
  const short = read({ seen: leaning }).palm.size;
  expect(short).toBeGreaterThan(0.2 * read({ seen: flat }).palm.size);
  expect(short).toBeCloseTo((Math.hypot(...across(leaning)) * 1.3) / 1000);
});

test('an answer without all of the points is an error, not a hand', () => {
  expect(() => read({ body: OPEN.slice(0, 9) })).toThrow('The hand has 9 points, not 21');
});

/** From the first knuckle to the last one. */
function across(points: readonly { x: number; y: number }[]): [number, number] {
  const [first, last] = [points[5], points[17]];
  if (!first || !last) throw new Error('It has no knuckles');
  return [last.x - first.x, last.y - first.y];
}
