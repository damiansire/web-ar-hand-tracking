import { expect, test } from 'vitest';
import type { Body, Point } from './body';
import { beatAt } from './crow-shape';
import { APART, crowAt, featherAt, redAt, takeApart, wearAt } from './flock';

const WIDE = 16 / 9;

/** All the squares of a picture that are inside of something. */
function squares(isInside: (spot: Point) => boolean): Body {
  const all: Point[] = [];
  for (let y = 0.5 / 27; y < 1; y += 1 / 27) {
    for (let x = 0.5 / 27; x < WIDE; x += 1 / 27) if (isInside({ x, y })) all.push({ x, y });
  }
  return all;
}

const bodies: Record<string, Body> = {
  'somebody at a desk': squares(
    ({ x, y }) => Math.hypot(x - 0.9, y - 0.3) < 0.18 || (y > 0.5 && Math.abs(x - 0.9) < 0.4),
  ),
  'somebody who fills the picture': squares(() => true),
  'somebody far away': squares(({ x, y }) => Math.abs(x - 0.4) < 0.08 && y > 0.6),
  'one square': [{ x: 0.5, y: 0.5 }],
};

/** Always the same luck, or a test would fail only some times. */
function luck(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test.each(Object.entries(bodies))(
  'nothing is left of %s, and nothing was missing before',
  (_, body) => {
    for (let seed = 1; seed <= 50; seed++) {
      const { pieces, radius } = takeApart(body, WIDE, luck(seed));
      expect(pieces.every((piece) => wearAt(piece, APART.from).hole === 0)).toBe(true);
      expect(pieces.every((piece) => wearAt(piece, APART.from).dark === 0)).toBe(true);
      // Whoever paints it stops painting the person here, so all of the holes have to be whole.
      expect(pieces.every((piece) => wearAt(piece, APART.until).hole === 1)).toBe(true);
      const open = body.filter(
        (spot) => !pieces.some(({ x, y }) => Math.hypot(x - spot.x, y - spot.y) < radius),
      );
      expect(open).toEqual([]);
    }
  },
);

test('the feet go before the head', () => {
  const { pieces } = takeApart(bodies['somebody at a desk'] ?? [], WIDE, luck(5));
  const mean = (some: readonly { torn: number }[]) =>
    some.reduce((sum, { torn }) => sum + torn, 0) / some.length;
  const [head, lap] = [pieces.filter(({ y }) => y < 0.4), pieces.filter(({ y }) => y > 0.8)];
  expect(mean(head) - mean(lap)).toBeGreaterThan(400);
});

test('each crow leaves where its piece was, and does not disappear in the air', () => {
  for (const [name, body] of Object.entries(bodies)) {
    for (let seed = 1; seed <= 20; seed++) {
      for (const piece of takeApart(body, WIDE, luck(seed)).pieces) {
        expect(crowAt(piece, 0)).toBeUndefined();
        expect(crowAt(piece, APART.still)).toBeUndefined();
        const ages = Array.from({ length: APART.still }, (_, at) => crowAt(piece, at));
        const [first] = ages.filter((crow) => crow !== undefined);
        const last = ages.findLast((crow) => crow !== undefined);
        if (!first || !last) throw new Error('It never flew');
        expect(Math.hypot(first.x - piece.x, first.y - piece.y)).toBeLessThan(0.02);
        const { x, y, size } = last;
        const isOut = x < -size || x > WIDE + size || y < -size || y > 1 + size;
        // Almost: its last step is between two milliseconds.
        const near = Math.min(x + size, WIDE + size - x, y + size, 1 + size - y);
        expect(isOut || near < 0.03, name).toBe(true);
      }
    }
  }
});

test('all the feathers are gone at the end, and none is there before its crow', () => {
  const { pieces } = takeApart(bodies['somebody at a desk'] ?? [], WIDE, luck(9));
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
