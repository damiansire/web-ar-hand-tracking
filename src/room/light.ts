import type { Size } from './size';

/** The side of the squares where the light is measured, in pixels. The sizes to cut are made of them. */
const CELL = 16;

/** How far the light of one square reaches, in squares, and how many times it is spread. */
const REACH = { radius: 6, times: 3 };

/** What counts in a square with no room in sight: the light of the whole picture, by this much. */
const WHOLE = 0.02;

/** From 0 to 255. The most opaque a pixel can be to count as room, and not as the person. */
const CLEAR = 12;

/** From 0 to 255. With more difference than this, it is another thing and not another light. */
const LIKE = 60;

/**
 * Gives the photo of the room the light of the picture: it changes `room`. The camera corrects itself when
 * somebody sits down, and with the photo as it was the whole room would jump when the person leaves.
 */
export function matchLight(
  room: Uint8ClampedArray,
  picture: Uint8ClampedArray,
  person: Uint8ClampedArray,
  { width, height }: Size,
): void {
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  // The sum of each colour in each square, only where the room is seen.
  const inPicture = [0, 1, 2].map(() => new Float32Array(columns * rows));
  const inPhoto = [0, 1, 2].map(() => new Float32Array(columns * rows));

  for (let i = 0; i < width * height; i++) {
    const at = i * 4;
    if ((person[at + 3] ?? 0) > CLEAR || difference(room, picture, at) > LIKE) continue;
    const cell = Math.floor(i / width / CELL) * columns + Math.floor((i % width) / CELL);
    for (let colour = 0; colour < 3; colour++) {
      add(inPicture[colour], cell, picture[at + colour]);
      add(inPhoto[colour], cell, room[at + colour]);
    }
  }

  const gains = inPicture.map((sums, i) => spread(sums, inPhoto[i] ?? sums, columns, rows));
  for (let y = 0; y < height; y++) {
    const row = place(y, rows);
    for (let x = 0; x < width; x++) {
      const column = place(x, columns);
      const at = (y * width + x) * 4;
      for (let colour = 0; colour < 3; colour++) {
        const gain = gains[colour];
        if (!gain) continue;
        const top = between(gain, row.from * columns, column);
        const bottom = between(gain, row.to * columns, column);
        room[at + colour] = (room[at + colour] ?? 0) * (top + (bottom - top) * row.part);
      }
    }
  }
}

function add(sums: Float32Array | undefined, cell: number, amount = 0): void {
  if (sums) sums[cell] = (sums[cell] ?? 0) + amount;
}

/** The colour that differs most. */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray, at: number): number {
  let most = 0;
  for (let i = at; i < at + 3; i++) most = Math.max(most, Math.abs((a[i] ?? 0) - (b[i] ?? 0)));
  return most;
}

/** By how much to multiply each square. Behind the person it comes from the squares around. */
function spread(
  inPicture: Float32Array,
  inPhoto: Float32Array,
  columns: number,
  rows: number,
): Float32Array {
  const whole = [inPicture, inPhoto].map(
    // It starts at 1 and not at 0 because with no room in sight it would divide by zero.
    (sums) => (WHOLE * sums.reduce((sum, cell) => sum + cell, 1)) / sums.length,
  );
  let [above, below] = [inPicture, inPhoto];
  for (let time = 0; time < REACH.times; time++) {
    above = blur(blur(above, columns, rows, 1, columns), rows, columns, columns, 1);
    below = blur(blur(below, columns, rows, 1, columns), rows, columns, columns, 1);
  }
  return above.map(
    (amount, cell) => (amount + (whole[0] ?? 0)) / ((below[cell] ?? 0) + (whole[1] ?? 0)),
  );
}

/** Each square becomes the mean of its neighbours along one direction, `step` apart. */
function blur(cells: Float32Array, length: number, lines: number, step: number, line: number) {
  const { radius } = REACH;
  const blurred = new Float32Array(cells.length);
  for (let l = 0; l < lines; l++) {
    for (let i = 0; i < length; i++) {
      let sum = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(length - 1, i + radius); j++) {
        sum += cells[l * line + j * step] ?? 0;
      }
      blurred[l * line + i * step] = sum / (2 * radius + 1);
    }
  }
  return blurred;
}

interface Place {
  readonly from: number;
  readonly to: number;
  readonly part: number;
}

/** Between which two squares a pixel is, counting from their middles. */
function place(pixel: number, cells: number): Place {
  const at = Math.min(cells - 1, Math.max(0, (pixel + 0.5) / CELL - 0.5));
  const from = Math.floor(at);
  return { from, to: Math.min(cells - 1, from + 1), part: at - from };
}

function between(gain: Float32Array, row: number, { from, to, part }: Place): number {
  const left = gain[row + from] ?? 1;
  return left + ((gain[row + to] ?? 1) - left) * part;
}
