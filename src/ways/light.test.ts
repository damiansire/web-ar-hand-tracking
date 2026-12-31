import { expect, test } from 'vitest';
import { envLightOf, lightOf } from './light';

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

test.each([
  ['#b00010', [176, 0, 16]],
  ['#e00000', [224, 0, 0]],
  ['#ff2020', [255, 32, 32]],
  ['#ff0000', [255, 0, 0]],
  ['#701010', [112, 16, 16]],
])('in a room of %s, sand is not a strong red too', (_, wall) => {
  const { colour } = lightOf(room(wall, wall), 16, 0.5);
  // The sand of sand.frag in the light that sand.ts gives it, as the W3C turns it into light. A red is strong from 0.8 on.
  const [r = NaN, g = NaN, b = NaN] = [0.72, 0.53, 0.33]
    .map((part, i) => part * (colour[i] ?? NaN) ** 1.5)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  expect(r / (r + g + b)).toBeLessThan(0.78);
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

/** A room split vertically into a top colour and a bottom colour. */
function verticalRoom(top: readonly number[], bottom: readonly number[]): Uint8ClampedArray {
  const row = (rgb: readonly number[]) => Array.from({ length: 16 }, () => [...rgb, 255]).flat();
  return new Uint8ClampedArray([
    ...Array.from({ length: 5 }, () => row(top)).flat(),
    ...Array.from({ length: 5 }, () => row(bottom)).flat(),
  ]);
}

test('multi-zone room env separates bright ceiling from dark floor', () => {
  const env = envLightOf(verticalRoom(grey(220), grey(40)), 16, 0.5);
  expect(env.top[0]).toBeGreaterThan(env.bottom[0] + 0.35);
  expect(env.keyDir[1]).toBeGreaterThan(0.4);
  expect(Math.hypot(...env.keyDir)).toBeCloseTo(1, 5);
  expect(env.contrast).toBeGreaterThan(0.5);
});

test('multi-zone room env captures warm left vs cool right tints and direction', () => {
  const env = envLightOf(room([130, 80, 40], [150, 190, 230]), 16, 0.5);
  expect(env.left[0]).toBeGreaterThan(env.left[2]);
  expect(env.right[2]).toBeGreaterThan(env.right[0]);
  expect(env.keyDir[0]).toBeGreaterThan(0.3);
  expect(Math.hypot(...env.keyDir)).toBeCloseTo(1, 5);
});

test('multi-zone room env stays W3C red-flash safe in a pure red room', () => {
  const env = envLightOf(room([255, 0, 0], [255, 0, 0]), 16, 0.5);
  for (const zone of [env.top, env.bottom, env.left, env.right]) {
    const [r = NaN, g = NaN, b = NaN] = [0.72, 0.53, 0.33]
      .map((part, i) => part * (zone[i] ?? NaN) ** 1.5)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    expect(r / (r + g + b)).toBeLessThan(0.78);
  }
});

test('multi-zone room env stays finite and bounded at frame edges', () => {
  for (const x of [0, 1]) {
    const env = envLightOf(room(grey(120), grey(80)), 16, x);
    expect(Math.hypot(...env.keyDir)).toBeCloseTo(1, 5);
    expect(env.contrast).toBeGreaterThanOrEqual(0.15);
    expect(env.contrast).toBeLessThanOrEqual(0.85);
    for (const c of [...env.top, ...env.bottom, ...env.left, ...env.right, ...env.keyDir]) {
      expect(Number.isFinite(c)).toBe(true);
    }
  }
});
