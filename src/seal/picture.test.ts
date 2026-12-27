import { expect, test } from 'vitest';
import { fit, SIDE, toInput } from './picture';

test('a picture fits in the square without stretching', () => {
  expect(fit(1280, 720)).toEqual({ width: SIDE, height: 234 });
  expect(fit(720, 1280)).toEqual({ width: 234, height: SIDE });
});

test('the colours go one after the other, blue first and without the transparency', () => {
  const red = [255, 1, 2, 255];
  const blue = [3, 4, 254, 255];
  expect([...toInput(new Uint8ClampedArray([...red, ...blue]))]).toEqual([2, 254, 1, 4, 255, 3]);
});
