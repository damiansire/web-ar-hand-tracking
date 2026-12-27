import { expect, test } from 'vitest';
import { readSeal, ROWS } from './scores';

const ROW = 21;
const TIGER = 7;
const RAM = 12;
const DOG = 15;

/** An answer where every cell is empty except these ones. */
function answer(...cells: { row: number; values: Record<number, number> }[]): Float32Array {
  const numbers = new Float32Array(ROWS * ROW);
  for (const { row, values } of cells) {
    for (const [column, value] of Object.entries(values)) {
      numbers[row * ROW + Number(column)] = value;
    }
  }
  return numbers;
}

test('an empty picture has no seal', () => {
  expect(readSeal(answer(), 1280, 720).score).toBe(0);
});

test('the score is how sure it is of the box times how sure it is of the sign', () => {
  const { score } = readSeal(answer({ row: 0, values: { 4: 0.8, [TIGER]: 0.5 } }), 1280, 720);
  expect(score).toBeCloseTo(0.4);
});

test('the ram counts, another sign does not', () => {
  const ram = answer({ row: 9, values: { 4: 1, [RAM]: 0.7 } });
  const dog = answer({ row: 9, values: { 4: 1, [DOG]: 0.9 } });
  expect(readSeal(ram, 1280, 720).score).toBeCloseTo(0.7);
  expect(readSeal(dog, 1280, 720).score).toBe(0);
});

test('says where the hands of the best one are', () => {
  // The first row of the second size: 52 x 52 cells of 8 go before it. Its cells measure 16.
  const second = 52 * 52;
  const { hands } = readSeal(
    answer(
      { row: 3, values: { 4: 1, [TIGER]: 0.6 } },
      { row: second + 26 * 7 + 13, values: { 4: 1, [TIGER]: 0.9, 2: Math.log(6.5), 3: 0 } },
    ),
    1280,
    720,
  );
  expect(hands.x).toBeCloseTo((13 * 16) / 416);
  expect(hands.y).toBeCloseTo((7 * 16) / 234);
  expect(hands.size).toBeCloseTo((6.5 * 16) / 416);
});

test('an answer of another model is an error, not a picture without a seal', () => {
  expect(() => readSeal(new Float32Array(10), 1280, 720)).toThrow('The model gave 10 numbers');
});
