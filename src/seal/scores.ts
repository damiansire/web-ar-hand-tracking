import { fit, SIDE } from './picture';

/** What the model saw in one picture. */
export interface Reading {
  /** From 0 to 1, how much it looks like the seal. */
  readonly score: number;
  /** Where the hands are, in parts of the picture: 0.5 is the middle. With a low score, anywhere. */
  readonly hands: { readonly x: number; readonly y: number; readonly size: number };
}

// The model divides the square in cells of three sizes, and gives one row for each cell: the centre and
// the size of a box, how sure it is that there is a seal in it, and a score for each of its 16 signs.
const CELLS = [8, 16, 32];
const ROW = 5 + 16;
export const ROWS = CELLS.reduce((rows, cell) => rows + (SIDE / cell) ** 2, 0);

// The ram is almost the same seal, and the model takes the tiger of some people for it.
const TIGER = 5 + 2;
const RAM = 5 + 7;

/** The best tiger, or ram, of the answer of the model to a picture of this size. */
export function readSeal(answer: Float32Array, width: number, height: number): Reading {
  if (answer.length !== ROWS * ROW) {
    throw new Error(`The model gave ${String(answer.length)} numbers, not ${String(ROWS * ROW)}`);
  }
  const at = (index: number) => answer[index] ?? 0;
  let score = 0;
  let best = { row: 0, cell: SIDE, column: 0, line: 0 };
  let row = 0;
  for (const cell of CELLS) {
    const side = SIDE / cell;
    for (let i = 0; i < side * side; i++, row += ROW) {
      const found = at(row + 4) * Math.max(at(row + TIGER), at(row + RAM));
      if (found <= score) continue;
      score = found;
      best = { row, cell, column: i % side, line: Math.floor(i / side) };
    }
  }
  const drawn = fit(width, height);
  return {
    score,
    hands: {
      x: ((at(best.row) + best.column) * best.cell) / drawn.width,
      y: ((at(best.row + 1) + best.line) * best.cell) / drawn.height,
      // In parts of the width, because a circle around the hands has only one size.
      size: (Math.exp(Math.max(at(best.row + 2), at(best.row + 3))) * best.cell) / drawn.width,
    },
  };
}
