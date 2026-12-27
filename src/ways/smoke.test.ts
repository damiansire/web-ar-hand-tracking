import { expect, test } from 'vitest';
import type { Body, Point } from './body';
import { mixAt } from '../room/vanish';
import { FALL } from './log';
import program from './smoke.frag?raw';
import { burst, COVERED, dust, HIDES, MOST, puffAt, spread } from './smoke';

/** All the squares of a picture that are inside of something. */
function squares(isInside: (spot: Point) => boolean, wide = 16 / 9): Body {
  const all: Point[] = [];
  for (let y = 0.02; y < 1; y += 1 / 27) {
    for (let x = 0.02; x < wide; x += 1 / 27) if (isInside({ x, y })) all.push({ x, y });
  }
  return all;
}

const bodies: Record<string, Body> = {
  'somebody at a desk': squares(
    ({ x, y }) => Math.hypot(x - 0.9, y - 0.3) < 0.18 || (y > 0.5 && Math.abs(x - 0.9) < 0.4),
  ),
  'somebody who fills the picture': squares(() => true),
  'somebody far away': squares(({ x, y }) => Math.abs(x - 0.4) < 0.08 && y > 0.6),
  'arms wide open': squares(({ x, y }) => Math.abs(y - 0.6) < 0.06 || Math.abs(x - 0.9) < 0.1),
  'one square': [{ x: 0.5, y: 0.5 }],
};

/** Always the same luck, or a test would fail only some times. */
function luck(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test.each(Object.entries(bodies))('%s cannot be seen when they change places', (_, body) => {
  for (let seed = 1; seed <= 200; seed++) {
    const puffs = burst(body, 1000, luck(seed));
    const { hide, fade } = COVERED;
    for (const since of [hide, hide + fade / 2, hide + fade]) {
      const seen = puffs.flatMap((puff) => puffAt(puff, 1000 + since) ?? []);
      const open = body.filter(
        (spot) =>
          !seen.some(
            ({ x, y, radius, eaten }) =>
              eaten === 0 && Math.hypot(x - spot.x, y - spot.y) < radius * HIDES,
          ),
      );
      expect(open).toEqual([]);
    }
  }
});

test('they leave and come back at the same moment of the cloud', () => {
  for (const isLeaving of [true, false]) {
    expect(mixAt(COVERED.hide, isLeaving, COVERED).person).toBeCloseTo(isLeaving ? 1 : 0);
    expect(mixAt(COVERED.hide + COVERED.fade, isLeaving, COVERED).person).toBeCloseTo(
      isLeaving ? 0 : 1,
    );
  }
});

test('the program takes as many puffs as we say', () => {
  expect(program).toContain(`const int MOST = ${String(MOST)};`);
});

test('all the smoke of leaving fits in what the program takes, and goes away', () => {
  for (const body of Object.values(bodies)) {
    const puffs = [...burst(body, 0, luck(3)), ...dust({ x: 1, y: 1 }, 0.3, FALL.land, luck(3))];
    expect(puffs.length).toBeLessThanOrEqual(MOST);
    expect(puffs.flatMap((puff) => puffAt(puff, FALL.still) ?? [])).toEqual([]);
  }
});

test('a puff is not there before it comes out, and shrinks to nothing', () => {
  const [puff] = dust({ x: 1, y: 1 }, 0.3, 500, luck(1));
  if (!puff) throw new Error('No dust');
  expect(puffAt(puff, 499)).toBeUndefined();
  expect(puffAt(puff, 500)?.eaten).toBe(puff.thin);
  expect(puffAt(puff, 500 + puff.life - 1)?.eaten).toBeCloseTo(1, 1);
  expect(puffAt(puff, 500 + puff.life)).toBeUndefined();
});

test('the spots are far from each other, and none of the rest is farther than the gap', () => {
  const body = squares(() => true);
  const { spots, gap } = spread(body, { x: 0.9, y: 0.5 }, 12);
  expect(spots).toHaveLength(12);
  const far = (a: Point) => Math.min(...spots.map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
  expect(Math.max(...body.map(far))).toBeCloseTo(gap);
});
