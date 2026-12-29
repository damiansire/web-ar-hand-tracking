import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import type { Body } from './body';
import {
  BURN,
  burningAt,
  COMING_BACK,
  edgeAt,
  emberAt,
  FLARE,
  FRAYED,
  LEAVING,
  lightAt,
  MOST,
  pastAt,
  smokeAt,
  STEPS,
  throwEmbers,
  UNEVEN,
  wallAt,
} from './burn';
import program from './fire.frag?raw';

const ways = [
  ['leaving', true, BURN.from, BURN.still],
  ['coming back', false, 0, FLARE.still],
] as const;

/** Somebody at a desk, in squares. */
const body: Body = Array.from({ length: 27 * 48 }, (_, i) => ({
  x: ((i % 48) + 0.5) / 27,
  y: (Math.floor(i / 48) + 0.5) / 27,
})).filter(
  ({ x, y }) => Math.hypot(x - 0.9, y - 0.3) < 0.18 || (y > 0.5 && Math.abs(x - 0.9) < 0.4),
);

/** Always the same luck, or a test would fail only some times. */
function luck(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test('the program takes as many embers and moments of the past as we say', () => {
  expect(program).toContain(`const int MOST = ${String(MOST)};`);
  expect(program).toContain(`const int STEPS = ${String(STEPS)};`);
});

test('the edge starts under all of them and ends over all of them, also where it is late', () => {
  expect(edgeAt(BURN.from)).toBeCloseTo(-UNEVEN);
  expect(edgeAt(BURN.gone)).toBeCloseTo(1 + UNEVEN);
  for (let at: number = BURN.from; at < BURN.still; at++) {
    expect(edgeAt(at + 1)).toBeGreaterThan(edgeAt(at));
  }
});

test.each(ways)('%s, it ends in the picture as it is', (_, leaving, from, still) => {
  const embers = throwEmbers(body, leaving, luck(5));
  for (const at of [from, still]) {
    expect(lightAt(at, leaving)).toBeCloseTo(0);
    expect(smokeAt(at, leaving)).toBe(0);
    expect(embers.flatMap((ember) => emberAt(ember, at) ?? [])).toEqual([]);
  }
  const fuels = pastAt(still, leaving).filter((__, i) => i % 4 === 3);
  expect(fuels).toEqual(fuels.map(() => 0));
});

test('only the fire paints whoever leaves', () => {
  for (let at = BURN.from + 2; at < BURN.still; at += 10) {
    expect(mixAt(at, true, LEAVING)).toEqual({ still: 1, person: 0 });
  }
});

test('coming back, nothing is seen through the flames while the person and the camera take their place', () => {
  let changes = 0;
  for (let since = 1; since <= FLARE.still; since++) {
    const [before, now] = [since - 1, since].map((at) => mixAt(at, false, COMING_BACK));
    // Until it settles, what changes is the light of the room.
    if (before?.person === now?.person && before?.still === now?.still) continue;
    changes++;
    expect(wallAt(since, false) - FRAYED).toBeGreaterThanOrEqual(1 + UNEVEN - 1e-9);
  }
  expect(changes).toBeGreaterThan(100);
  expect(mixAt(FLARE.falls, false, COMING_BACK)).toEqual({ still: 0, person: 1 });
});

test('the program never gets the two ends of something the other way around, which is not defined', () => {
  for (const [, leaving, from, still] of ways) {
    for (let at: number = from; at <= still; at++) {
      const past = pastAt(at, leaving);
      for (let i = 0; i < past.length; i += 4) {
        expect(past[i + 1]).toBeLessThan(past[i + 2] ?? NaN);
      }
    }
  }
});

test('nor the ones that are written in it', () => {
  const written = [...program.matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)];
  expect(written.length).toBeGreaterThan(10);
  for (const [all, low, high] of written) {
    expect(Number(low), all).toBeLessThan(Number(high));
  }
});

test('no colour of the fire is a saturated red, which must not come and go', () => {
  // As the W3C counts it: of all the light of a colour, four fifths or more are red.
  const light = (part: number) =>
    part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  const colours = [...program.matchAll(/vec3\((0\.9\d*|1\.0), ([\d.]+), ([\d.]+)\)/g)];
  expect(colours.length).toBeGreaterThan(5);
  for (const [colour, ...parts] of colours) {
    const [red = 0, green = 0, blue = 0] = parts.map((part) => light(Number(part)));
    expect(red / (red + green + blue), colour).toBeLessThan(0.8);
  }
});

test.each(ways)('%s, nothing of it jumps', (_, leaving, from, still) => {
  for (let at: number = from; at < still; at++) {
    const [one, other] = [burningAt(at, leaving), burningAt(at + 1, leaving)];
    expect(Math.abs(other.fuel - one.fuel)).toBeLessThan(0.03);
    expect(Math.abs(other.low - one.low)).toBeLessThan(0.01);
    expect(Math.abs(other.high - one.high)).toBeLessThan(0.01);
    expect(Math.abs(lightAt(at + 1, leaving) - lightAt(at, leaving))).toBeLessThan(0.02);
    expect(Math.abs(wallAt(at + 1, leaving) - wallAt(at, leaving))).toBeLessThan(0.01);
    expect(Math.abs(smokeAt(at + 1, leaving) - smokeAt(at, leaving))).toBeLessThan(0.01);
  }
});

test.each(ways)('%s, the embers come out of what burns, go up and turn off', (_, leaving) => {
  for (const ember of throwEmbers(body, leaving, luck(9))) {
    expect(body).toContainEqual({ x: ember.x, y: ember.y });
    const { born, life } = ember;
    const [first, last] = [emberAt(ember, born + 1), emberAt(ember, born + life - 1)];
    expect(last?.y).toBeLessThan(first?.y ?? 0);
    expect(last?.heat).toBeLessThan(0.05);
    expect(emberAt(ember, born - 1)).toBeUndefined();
    expect(emberAt(ember, born + life + 1)).toBeUndefined();
  }
});
