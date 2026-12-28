import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import { coverAt, GIVEN_BACK, HURRY, SWALLOW, SWALLOWED, swallowAt } from './swallow';
import { headOf } from './spiral';

test('it starts from the picture as it is, and ends in the room as it is', () => {
  const nothing = { swirl: 0, pull: 0, hole: 0 };
  expect(swallowAt(0)).toEqual(nothing);
  expect(swallowAt(SWALLOW.from)).toEqual(nothing);
  const { swirl, pull, hole } = swallowAt(SWALLOW.still);
  expect(swirl).toBeCloseTo(0);
  expect(hole).toBe(0);
  // At 1 the program does not paint the person.
  expect(pull).toBe(1);
});

test('nobody is seen after the hole closes', () => {
  for (let at: number = SWALLOW.gone; at <= SWALLOW.still; at += 10) {
    expect(swallowAt(at).pull).toBe(1);
  }
});

test('nothing of it jumps', () => {
  for (let at = 0; at < SWALLOW.still; at++) {
    const [before, after] = [swallowAt(at), swallowAt(at + 1)];
    expect(Math.abs(after.swirl - before.swirl)).toBeLessThan(0.02);
    expect(Math.abs(after.pull - before.pull)).toBeLessThan(0.01);
    expect(Math.abs(after.hole - before.hole)).toBeLessThan(0.02);
  }
});

test('only the spiral paints the person while it turns, also when they come back', () => {
  for (let at = SWALLOW.from + 2; at < SWALLOW.still; at += 10) {
    expect(mixAt(at, true, SWALLOWED).person).toBe(0);
    expect(mixAt((SWALLOW.still - at) / HURRY, false, GIVEN_BACK).person).toBe(0);
  }
});

test('when they come back, the room takes the light of now little by little', () => {
  expect(coverAt(0, false)).toBe(0);
  for (let since = 0; since < GIVEN_BACK.settle; since += 10) {
    expect(coverAt(since + 10, false) - coverAt(since, false)).toBeLessThan(0.11);
  }
  expect(coverAt(GIVEN_BACK.settle, false)).toBe(1);
  expect(coverAt(0, true)).toBe(1);
});

test('without eyes it turns around the middle of the head', () => {
  const head = [0.86, 0.9, 0.94].map((x) => ({ x, y: 0.2 }));
  const shoulders = [0.4, 0.7, 1, 1.3].map((x) => ({ x, y: 0.9 }));
  const { x, y } = headOf([...head, ...shoulders]);
  expect(x).toBeCloseTo(0.9);
  expect(y).toBeCloseTo(0.2);
});
