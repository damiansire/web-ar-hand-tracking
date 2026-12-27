import { expect, test } from 'vitest';
import { mixAt, TIMES } from './vanish';

const WHOLE = TIMES.settle + TIMES.fade;
const moments = Array.from({ length: WHOLE / 10 + 1 }, (_, i) => i * 10);

test('leaving goes from the camera to nobody', () => {
  expect(mixAt(0, true)).toEqual({ still: 0, person: 1 });
  expect(mixAt(WHOLE, true)).toEqual({ still: 1, person: 0 });
  expect(mixAt(Infinity, true)).toEqual({ still: 1, person: 0 });
});

test('coming back is the same from the end', () => {
  for (const at of moments) expect(mixAt(at, false)).toEqual(mixAt(WHOLE - at, true));
});

test('the person starts to fade only when the camera is not seen, or they would be seen twice', () => {
  for (const at of moments) {
    const { still, person } = mixAt(at, true);
    expect(still === 1 || person === 1).toBe(true);
  }
});
