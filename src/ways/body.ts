/** Everything here is in heights of the picture, from its top left corner, so a circle is a circle. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The squares of the picture where somebody is seen. */
export type Body = readonly Point[];

/** How opaque a square has to be, from 0 to 255, to be somebody. */
const THERE = 60;

/** Finds the person in a small picture with nothing around them. */
export function findBody(rgba: Uint8ClampedArray, columns: number): Body {
  const rows = rgba.length / 4 / columns;
  const body: Point[] = [];
  for (let i = 0; i < columns * rows; i++) {
    if ((rgba[i * 4 + 3] ?? 0) < THERE) continue;
    body.push({ x: ((i % columns) + 0.5) / rows, y: (Math.floor(i / columns) + 0.5) / rows });
  }
  return body;
}

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export function boxOf(body: Body): Box {
  const xs = body.map(({ x }) => x);
  const ys = body.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}
