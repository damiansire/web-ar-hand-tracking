import { expect, test } from 'vitest';
import { lightOf } from './light';

/** A room of two halves, each of one colour. */
function room(left: readonly number[], right: readonly number[]): Uint8ClampedArray {
  const row = [...Array.from({ length: 8 }, () => left), ...Array.from({ length: 8 }, () => right)];
  return new Uint8ClampedArray(
    Array.from({ length: 9 }, () => row.flatMap((rgb) => [...rgb, 255])).flat(),
  );
}

const grey = (level: number) => [level, level, level];

test('a white thing does not shine in a dark room', () => {
  const [bright] = lightOf(room(grey(200), grey(200)), 16, 0.5).colour;
  const [dark] = lightOf(room(grey(15), grey(15)), 16, 0.5).colour;
  expect(bright).toBe(1);
  expect(dark).toBeLessThan(0.55);
});

test('it takes some of the colour of the room, and stays almost white', () => {
  const { colour } = lightOf(room([140, 90, 50], [140, 90, 50]), 16, 0.5);
  const [red, , blue] = colour;
  expect(red).toBeGreaterThan(blue);
  expect(blue / red).toBeGreaterThan(0.75);
});

test('nothing is brighter than white, also in a bright room of one colour', () => {
  for (const rgb of [
    [230, 120, 80],
    [0, 0, 255],
  ]) {
    expect(Math.max(...lightOf(room(rgb, rgb), 16, 0.5).colour)).toBeLessThanOrEqual(1);
  }
});

test('the light comes from the brighter side of where the thing is', () => {
  expect(lightOf(room(grey(200), grey(60)), 16, 0.5).side).toBeLessThan(-0.5);
  expect(lightOf(room(grey(60), grey(200)), 16, 0.5).side).toBeGreaterThan(0.5);
  expect(lightOf(room(grey(90), grey(90)), 16, 0.5).side).toBe(0);
});

test('at the edge of the picture there is still a light', () => {
  for (const x of [0, 1]) {
    const { side } = lightOf(room(grey(90), grey(90)), 16, x);
    expect(Math.abs(side)).toBeLessThanOrEqual(1);
  }
});
