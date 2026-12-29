import { expect, test } from 'vitest';
import { darkAt } from '../room/vanish';
import { findBody, type Body, type Point } from './body';
import { beatAt } from './crow-shape';
import {
  APART,
  BACK_SPEED,
  COMING_BACK,
  crowAt,
  featherAt,
  RED,
  redAt,
  restAt,
  takeApart,
  wearAt,
} from './flock';

const [COLUMNS, ROWS] = [48, 27];
const GRID = { wide: COLUMNS / ROWS, square: 1 / ROWS };

/** How many points of a person there are in the side of one square. */
const FINE = 8;

type Shape = (spot: Point) => boolean;

/** All the points of a person, much nearer to each other than the squares. */
function pointsOf(isInside: Shape): Point[] {
  const all: Point[] = [];
  for (let row = 0.5; row < ROWS * FINE; row++) {
    for (let column = 0.5; column < COLUMNS * FINE; column++) {
      const point = { x: column / FINE / ROWS, y: row / FINE / ROWS };
      if (isInside(point)) all.push(point);
    }
  }
  return all;
}

/** As the crows find them: in a small picture, where a square at the edge is only partly of the person. */
function bodyOf(isInside: Shape): Body {
  const rgba = new Uint8ClampedArray(COLUMNS * ROWS * 4);
  const parts = new Map<number, number>();
  for (const { x, y } of pointsOf(isInside)) {
    const square = Math.floor(y * ROWS) * COLUMNS + Math.floor(x * ROWS);
    parts.set(square, (parts.get(square) ?? 0) + 1);
  }
  for (const [square, points] of parts) rgba[square * 4 + 3] = (255 * points) / FINE ** 2;
  return findBody(rgba, COLUMNS);
}

const atDesk: Shape = ({ x, y }) =>
  Math.hypot(x - 0.9, y - 0.3) < 0.18 || (y > 0.5 && Math.abs(x - 0.9) < 0.4);

const people: Record<string, Shape> = {
  'somebody at a desk': atDesk,
  'somebody with a hand up': (spot) =>
    atDesk(spot) || (Math.abs(spot.x - 1.35 - 0.2 * spot.y) < 0.03 && spot.y > 0.1),
  'somebody who fills the picture': () => true,
  'somebody far away': ({ x, y }) =>
    Math.hypot(x - 0.41, y - 0.6) < 0.04 || (Math.abs(x - 0.41) < 0.07 && y > 0.65),
  'something as small as a square': ({ x, y }) => Math.hypot(x - 0.5, y - 0.5) < 0.02,
};

/** Always the same luck, or a test would fail only some times. */
function luck(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test.each(Object.entries(people))('nothing is left of %s', (_, shape) => {
  const body = bodyOf(shape);
  const points = pointsOf(shape);
  for (let seed = 1; seed <= 20; seed++) {
    const { pieces, radius } = takeApart(body, GRID, luck(seed));
    expect(pieces.every((piece) => wearAt(piece, APART.from).hole === 0)).toBe(true);
    expect(pieces.every((piece) => wearAt(piece, APART.from).dark === 0)).toBe(true);
    // Whoever paints it stops painting the person here, so all of the holes have to be whole.
    expect(pieces.every((piece) => wearAt(piece, APART.until).hole === 1)).toBe(true);
    const left = points.filter(
      (point) => !pieces.some(({ x, y }) => Math.hypot(x - point.x, y - point.y) < radius),
    );
    expect(left).toEqual([]);
  }
  expect(restAt(APART.from)).toBe(1);
  expect(restAt(APART.until)).toBe(0);
});

test('coming back, they are whole when it is dark, and the camera takes their place then', () => {
  const darkest = 'blink' in COMING_BACK ? COMING_BACK.blink : NaN;
  expect(darkAt(darkest, COMING_BACK)).toBe(1);
  const at = APART.still - darkest * BACK_SPEED;
  const { pieces } = takeApart(bodyOf(atDesk), GRID, luck(5));
  expect(pieces.every((piece) => wearAt(piece, at).hole === 0)).toBe(true);
  expect(pieces.every((piece) => wearAt(piece, at).dark === 0)).toBe(true);
});

test('the feet go before the head', () => {
  const { pieces } = takeApart(bodyOf(atDesk), GRID, luck(5));
  const mean = (some: readonly { torn: number }[]) =>
    some.reduce((sum, { torn }) => sum + torn, 0) / some.length;
  const [head, lap] = [pieces.filter(({ y }) => y < 0.4), pieces.filter(({ y }) => y > 0.8)];
  expect(mean(head) - mean(lap)).toBeGreaterThan(400);
});

// It follows each crow for every millisecond. On a busy computer that takes more than the 5 seconds that a test has.
test('each crow leaves where its piece was, and does not disappear in the air', () => {
  for (const [name, shape] of Object.entries(people)) {
    const body = bodyOf(shape);
    for (let seed = 1; seed <= 20; seed++) {
      for (const piece of takeApart(body, GRID, luck(seed)).pieces) {
        expect(crowAt(piece, 0)).toBeUndefined();
        expect(crowAt(piece, APART.still)).toBeUndefined();
        const ages = Array.from({ length: APART.still }, (_, at) => crowAt(piece, at));
        const [first] = ages.filter((crow) => crow !== undefined);
        const last = ages.findLast((crow) => crow !== undefined);
        if (!first || !last) throw new Error('It never flew');
        expect(Math.hypot(first.x - piece.x, first.y - piece.y)).toBeLessThan(0.02);
        const { x, y, size } = last;
        const isOut = x < -size || x > GRID.wide + size || y < -size || y > 1 + size;
        // Almost: its last step is between two milliseconds.
        const near = Math.min(x + size, GRID.wide + size - x, y + size, 1 + size - y);
        expect(isOut || near < 0.03, name).toBe(true);
      }
    }
  }
}, 30_000);

test('all the feathers are gone at the end, and none is there before its crow', () => {
  const { pieces } = takeApart(bodyOf(atDesk), GRID, luck(9));
  const losing = pieces.filter(({ feather }) => feather);
  expect(losing.length).toBeGreaterThan(10);
  for (const piece of losing) {
    expect(featherAt(piece, piece.torn)).toBeUndefined();
    expect(featherAt(piece, APART.still)?.seen).toBe(0);
  }
});

test('the eyes light up before the rest, and nothing is red at the ends', () => {
  expect(redAt(0)).toEqual({ eyes: 0, all: 0 });
  expect(redAt(240).eyes).toBeGreaterThan(0.5);
  expect(redAt(240).all).toBe(0);
  expect(redAt(APART.from + 200).all).toBe(1);
  expect(redAt(APART.still).all).toBe(0);
});

test('the red light stays while many crows still cross the picture', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const { pieces } = takeApart(bodyOf(atDesk), GRID, luck(seed));
    for (let at = APART.from + 200; at < APART.still; at += 50) {
      const inside = pieces.filter((piece) => {
        const crow = crowAt(piece, at);
        return crow && crow.x > 0 && crow.x < GRID.wide && crow.y > 0 && crow.y < 1;
      });
      if (inside.length > 0.4 * pieces.length) expect(redAt(at).all).toBe(1);
    }
  }
});

test('under the red light no crow is a flash, and the red is not a saturated one', () => {
  // As the W3C counts them: a flash is a tenth of the light of white, and in a saturated red four fifths of the light of
  // the colour are red. The room has no colours of its own by then. A call can move a colour, so both are kept away.
  const light = (part: number) =>
    part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  const colours = RED.flatMap(({ colour }, i) => {
    const next = RED[i + 1]?.colour ?? colour;
    return [0, 0.25, 0.5, 0.75].map((way) =>
      colour.map((part, j) => part + ((next[j] ?? 0) - part) * way),
    );
  });
  for (const colour of colours) {
    for (const grey of [0.05, 0.2, 0.5, 1]) {
      const [red = 0, green = 0, blue = 0] = colour.map((part) => light((part / 255) * grey));
      expect(red / (red + green + blue)).toBeLessThan(0.72);
      expect(0.2126 * red + 0.7152 * green + 0.0722 * blue).toBeLessThan(0.08);
      // It is still a red, and not a brown.
      expect(red).toBeGreaterThan(green + blue);
    }
  }
});

test('the wings go down open and up closed', () => {
  for (let phase = -1; phase < 1; phase += 0.05) {
    const { reach, fold } = beatAt(phase);
    expect(reach).toBeGreaterThan(0.5);
    expect(reach).toBeLessThanOrEqual(1);
    const isRising = phase - Math.floor(phase) > 0.5;
    if (!isRising) expect(fold).toBe(0);
  }
  expect(beatAt(0.75).fold).toBeGreaterThan(0.7);
});
