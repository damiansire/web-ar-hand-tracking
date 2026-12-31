import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import {
  COMING_BACK,
  erodeAt,
  LEAVES,
  LEAVING,
  releaseTimeFor,
  RETURNS,
  sandAt,
  standOf,
  tonesOf,
  type Sand,
} from './statue';

test('it starts from the picture as it is, and ends in the room as it is', () => {
  const start = sandAt(LEAVES.from, true);
  expect([start.erode, start.pile, start.wind, start.dust, start.shut]).toEqual([0, 0, 0, 0, 0]);
  const end = sandAt(LEAVES.still, true);
  expect(end.erode).toBeGreaterThan(1.05);
  expect([end.pile, end.wind, end.dust]).toEqual([0, 1, 0]);
});

test('the person hands off cleanly to the shader right at LEAVES.from', () => {
  for (let at = 0; at < LEAVES.from; at += 5) {
    expect(mixAt(at, true, LEAVING).person).toBe(1);
    expect(sandAt(at, true).erode).toBe(0);
  }
  expect(mixAt(LEAVES.from + 1, true, LEAVING).person).toBe(0);
});

test('the person of the cut is never seen when they come back', () => {
  for (let since = 0; since <= COMING_BACK.whole; since += 5) {
    expect(mixAt(since, false, COMING_BACK).person).toBe(0);
  }
});

test('the camera is seen only when the sand starts shedding off them', () => {
  for (let since = 0; since < RETURNS.opens; since += 5) {
    const { shut, shed } = sandAt(since, false);
    expect(shed).toBeLessThan(0);
    if (mixAt(since, false, COMING_BACK).still < 1) expect(shut).toBe(1);
  }
  expect(mixAt(RETURNS.opens, false, COMING_BACK).still).toBe(0);
});

test('when it opens the sand has gathered, and at the end nothing of it is left', () => {
  for (const since of [RETURNS.stands, RETURNS.opens]) {
    const { gather, wind } = sandAt(since, false);
    expect([gather, wind]).toEqual([1, 0]);
  }
  const end = sandAt(RETURNS.still, false);
  expect(end.pile).toBeCloseTo(0);
  expect(end.dust).toBeCloseTo(0);
  expect(end.shut).toBe(0);
});

test('coming back blows sand into a pile before gathering the silhouette, and wind calms before standing', () => {
  const blowing = sandAt(320, false);
  expect(blowing.wind).toBeGreaterThan(0.8);
  expect(blowing.gather).toBe(0);
  const piled = sandAt(RETURNS.piled, false);
  expect(piled.pile).toBeGreaterThan(0.8);
  const standing = sandAt(RETURNS.stands, false);
  expect(standing.wind).toBe(0);
  expect(standing.gather).toBe(1);
});

test('coming back, the last picture has nothing of the room of the cut', () => {
  const FRAME = 1000 / 60;
  expect(sandAt(RETURNS.still - FRAME, false).shut).toBe(0);
});

test('erodeAt(releaseTimeFor(order)) matches order across [0, 1]', () => {
  for (let i = 0; i <= 20; i++) {
    const order = i / 20;
    expect(erodeAt(releaseTimeFor(order))).toBeCloseTo(order, 3);
  }
});

test('pileBuild is monotonic and stays high during wind while pile returns to zero', () => {
  let previous = 0;
  for (let at = 0; at <= LEAVES.still; at += 10) {
    const state = sandAt(at, true);
    expect(state.pileBuild).toBeGreaterThanOrEqual(previous - 1e-9);
    previous = state.pileBuild;
  }
  expect(sandAt(LEAVES.fallen + 200, true).pileBuild).toBeGreaterThan(0.95);
  expect(sandAt(LEAVES.still, true).pile).toBe(0);
});

test.each([
  [true, LEAVES.still],
  [false, RETURNS.still],
])('nothing of it jumps (leaving: %s)', (leaving, still) => {
  const parts = ['erode', 'pile', 'pileBuild', 'wind', 'dust', 'gather', 'shut'] as const;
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
])('the stand is as tall as somebody %s, with their hair', (_, top, bottom) => {
  const square = 1 / 27;
  const body = [0.7, 0.9, 1.1].flatMap((x) => [top, bottom].map((y) => ({ x, y })));
  const { foot, tall, broad } = standOf(body, square);
  expect(foot.x).toBeCloseTo(0.9);
  expect(foot.y).toBeGreaterThanOrEqual(Math.min(1, bottom + square / 2));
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
