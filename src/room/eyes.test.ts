import { expect, test } from 'vitest';
import { findEyes, lookAt, toBluePlanes } from './eyes';

const PICTURE = { width: 1280, height: 720 };
const look = lookAt(PICTURE);

/** What the model says when it sees faces: which square of 16 pixels, how sure, and where the eyes are from its corner. */
function saying(...faces: { column: number; row: number; sure: number }[]) {
  const said = new Map<string, Float32Array>();
  for (const step of [8, 16, 32]) {
    const squares = (look.width / step) * (look.height / step);
    said.set(`cls_${String(step)}`, new Float32Array(squares));
    said.set(`obj_${String(step)}`, new Float32Array(squares));
    said.set(`kps_${String(step)}`, new Float32Array(squares * 10));
  }
  for (const { column, row, sure } of faces) {
    const i = row * (look.width / 16) + column;
    said.get('cls_16')?.fill(sure, i, i + 1);
    said.get('obj_16')?.fill(sure, i, i + 1);
    said.get('kps_16')?.set([-0.5, 0.25, 1.5, 0.25], i * 10);
  }
  return (name: string) => said.get(name) ?? new Float32Array();
}

test('looks at a small picture with whole squares, of any shape', () => {
  expect(look).toEqual({ width: 320, height: 192, scale: 0.25 });
  expect(lookAt({ width: 720, height: 1280 })).toEqual({ width: 192, height: 320, scale: 0.25 });
  // It is not made larger: there is nothing else to see in it.
  expect(lookAt({ width: 200, height: 100 })).toEqual({ width: 224, height: 128, scale: 1 });
});

test('gives the eyes in heights of the picture', () => {
  const eyes = findEyes(saying({ column: 10, row: 4, sure: 0.9 }), look, PICTURE, () => true);
  // A square of 16 pixels of the small picture is 64 of the large one.
  expect(eyes?.left.x).toBeCloseTo((9.5 * 64) / 720);
  expect(eyes?.right.x).toBeCloseTo((11.5 * 64) / 720);
  expect(eyes?.left.y).toBeCloseTo((4.25 * 64) / 720);
});

test('takes the face that it is most sure of, and none when it is not sure', () => {
  const one = { column: 3, row: 4, sure: 0.7 };
  const other = { column: 12, row: 4, sure: 0.8 };
  const x = (11.5 * 64) / 720;
  expect(findEyes(saying(one, other), look, PICTURE, () => true)?.left.x).toBeCloseTo(x);
  expect(findEyes(saying(other, one), look, PICTURE, () => true)?.left.x).toBeCloseTo(x);
  expect(findEyes(saying({ ...one, sure: 0.4 }), look, PICTURE, () => true)).toBeUndefined();
});

test('does not take the eyes of a photo on the wall', () => {
  const poster = { column: 3, row: 2, sure: 0.95 };
  const person = { column: 12, row: 4, sure: 0.7 };
  const isPerson = (x: number) => x > 640;
  const eyes = findEyes(saying(poster, person), look, PICTURE, isPerson);
  expect(eyes?.left.x).toBeCloseTo((11.5 * 64) / 720);
});

test('does not take an eye that is out of the picture', () => {
  // Its left eye is 32 pixels before the left edge.
  const cut = { column: 0, row: 4, sure: 0.9 };
  expect(findEyes(saying(cut), look, PICTURE, () => true)).toBeUndefined();
});

test('gives the colours from blue to red', () => {
  expect([...toBluePlanes(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))]).toEqual([
    3, 6, 2, 5, 1, 4,
  ]);
});
