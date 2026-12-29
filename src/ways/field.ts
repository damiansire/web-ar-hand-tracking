import type { Point } from './body';

/** Some water that moves. Distances are in heights of the picture, and speeds in heights each second. */
export interface Drop extends Point {
  readonly vx: number;
  readonly vy: number;
  readonly radius: number;
  /** How much water it has, and how much air there is in it, which makes it white. */
  readonly deep: number;
  readonly white: number;
}

/** What is fast is seen as long as what it moves in this time, in seconds. */
const STREAK = 0.009;

/** How deep the water is at each square of the picture. The squares are larger than a pixel, and the drops melt together. */
export class Field {
  readonly columns: number;
  readonly rows: number;
  /** Two numbers for each square: how deep it is, and how much of that is white. */
  readonly squares: Float32Array<ArrayBuffer>;
  readonly #wide: number;

  /** `wide` is how wide the picture is, in heights of it. */
  constructor(wide: number, count: number) {
    this.#wide = wide;
    this.rows = Math.max(2, Math.round(Math.sqrt(count / wide)));
    this.columns = Math.max(2, Math.round(this.rows * wide));
    this.squares = new Float32Array(this.columns * this.rows * 2);
  }

  clear(): void {
    this.squares.fill(0);
  }

  add({ x, y, vx, vy, radius, deep, white }: Drop): void {
    const { columns, rows, squares } = this;
    const speed = Math.hypot(vx, vy);
    const long = radius + speed * STREAK;
    const [ux, uy] = speed > 0 ? [vx / speed, vy / speed] : [0, 1];
    const reachX = Math.hypot(ux * long, uy * radius);
    const reachY = Math.hypot(uy * long, ux * radius);
    const across = this.#wide / columns;
    const down = 1 / rows;
    const left = Math.max(0, Math.ceil((x - reachX) / across - 0.5));
    const right = Math.min(columns - 1, Math.floor((x + reachX) / across - 0.5));
    const top = Math.max(0, Math.ceil((y - reachY) / down - 0.5));
    const bottom = Math.min(rows - 1, Math.floor((y + reachY) / down - 0.5));
    // The same water in a longer drop is less deep.
    const much = deep * Math.sqrt(radius / long);
    for (let row = top; row <= bottom; row++) {
      const dy = (row + 0.5) * down - y;
      for (let column = left; column <= right; column++) {
        const dx = (column + 0.5) * across - x;
        const along = (dx * ux + dy * uy) / long;
        const aside = (dx * uy - dy * ux) / radius;
        const inside = 1 - along * along - aside * aside;
        if (inside <= 0) continue;
        const here = much * inside * inside;
        const i = (row * columns + column) * 2;
        squares[i] = (squares[i] ?? 0) + here;
        squares[i + 1] = (squares[i + 1] ?? 0) + here * white;
      }
    }
  }
}
