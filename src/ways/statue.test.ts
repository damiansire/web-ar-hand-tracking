import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import program from './sand.frag?raw';
import {
  COMING_BACK,
  LEAVES,
  LEAVING,
  RETURNS,
  sandAt,
  standOf,
  tonesOf,
  type Sand,
} from './statue';

test('it starts from the picture as it is, and ends in the room as it is', () => {
  const { climb, heap, crack, slump, shut } = sandAt(LEAVES.from, true);
  expect([climb, heap, crack, slump, shut]).toEqual([0, 0, 0, 0, 0]);
  // With all of the statue on the floor and all of the dune taken by the wind, the program paints nothing.
  const end = sandAt(LEAVES.still, true);
  expect([end.slump, end.wind, end.loose]).toEqual([1, 1, 0]);
});

test('the person goes away under a statue that covers all of them', () => {
  for (let at = 0; at <= LEAVES.still; at += 5) {
    if (mixAt(at, true, LEAVING).person === 1) continue;
    expect(sandAt(at, true).climb).toBe(1);
    if (mixAt(at, true, LEAVING).person > 0) expect(sandAt(at, true).slump).toBe(0);
  }
});

test('the person of the cut is never seen when they come back', () => {
  for (let since = 0; since <= COMING_BACK.whole; since += 5) {
    expect(mixAt(since, false, COMING_BACK).person).toBe(0);
  }
});

test('the camera is seen only when they come out of the statue', () => {
  for (let since = 0; since < RETURNS.opens; since += 5) {
    const { shut, opened } = sandAt(since, false);
    expect(opened).toBeLessThan(0);
    if (mixAt(since, false, COMING_BACK).still < 1) expect(shut).toBe(1);
  }
  expect(mixAt(RETURNS.opens, false, COMING_BACK).still).toBe(0);
});

test('when it opens the statue is whole, and at the end nothing of it is left', () => {
  for (const since of [RETURNS.stands, RETURNS.opens]) {
    const { climb, slump, wind } = sandAt(since, false);
    expect([climb, slump, wind]).toEqual([1, 0, 0]);
  }
  expect(sandAt(RETURNS.opens, false).crack).toBe(1);
  const { heap, loose } = sandAt(RETURNS.still, false);
  expect(heap).toBeCloseTo(0);
  expect(loose).toBe(0);
});

test('coming back, the last picture has nothing of the room of the cut', () => {
  const FRAME = 1000 / 60;
  expect(sandAt(RETURNS.still - FRAME, false).shut).toBe(0);
});

test('coming back, the last pieces are gone before the end', () => {
  const [groups = NaN, apart = NaN, lasts = NaN] = ['GROUPS', 'APART', 'LASTS'].map((name) =>
    Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(program)?.[1]),
  );
  expect((groups - 1) * apart + lasts).toBeLessThan((RETURNS.still - RETURNS.opens) / 1000);
});

test.each([
  [true, LEAVES.still],
  [false, RETURNS.still],
])('nothing of it jumps (leaving: %s)', (leaving, still) => {
  // What has fallen or was blown goes as fast as it wants.
  const parts = ['climb', 'crack', 'loose', 'slump', 'heap', 'wind', 'shut'] as const;
  const largest = (one: Sand, other: Sand) =>
    Math.max(...parts.map((part) => Math.abs(one[part] - other[part])));
  for (let at = 0; at < still; at++) {
    expect(largest(sandAt(at, leaving), sandAt(at + 1, leaving))).toBeLessThan(0.025);
  }
});

test.each([
  ['at a desk', 0.1, 0.98],
  ['far away', 0.4, 0.8],
  ['cut by the top too', 0.02, 0.98],
])('the statue is as tall as somebody %s, with their hair', (_, top, bottom) => {
  const square = 1 / 27;
  const body = [0.7, 0.9, 1.1].flatMap((x) => [top, bottom].map((y) => ({ x, y })));
  const { foot, tall, broad } = standOf(body, square);
  expect(foot.x).toBeCloseTo(0.9);
  expect(foot.y).toBeGreaterThanOrEqual(Math.min(1, bottom + square / 2));
  // The square over the highest one can have some of them.
  expect(foot.y - tall).toBeLessThanOrEqual(Math.max(0, top - 1.5 * square) + 1e-9);
  expect(broad * tall).toBeCloseTo(0.2 + square / 2);
});

const picture = (tones: readonly number[], there = 255) =>
  Uint8ClampedArray.from(tones.flatMap((tone) => [tone, tone, tone, there]));

test('the tones of somebody do not count what is around them, nor one bright spot', () => {
  const dark = Array.from({ length: 100 }, (_, i) => 20 + i * 0.6);
  const [low, high] = tonesOf(
    new Uint8ClampedArray([...picture([...dark, 255]), ...picture([255, 255, 255], 30)]),
  );
  expect(low).toBeCloseTo(0.09, 1);
  expect(high).toBeCloseTo(0.31, 1);
});

test('somebody all of one colour is not carved by the noise of the camera', () => {
  const [low, high] = tonesOf(picture([100, 101, 99, 100, 102, 100]));
  expect(high - low).toBeCloseTo(0.15);
  expect((low + high) / 2).toBeCloseTo(100 / 255);
});
