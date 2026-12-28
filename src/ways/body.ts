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

/**
 * Spots of a body, as far from each other as they can be, and how far from them the rest of the body is at
 * most: with puffs of that size nothing of it is seen.
 */
export function spread(body: Body, middle: Point, count: number): { spots: Point[]; gap: number } {
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const spots: Point[] = [];
  const gaps = body.map(() => Infinity);
  let next = body.reduce<Point | undefined>(
    (best, spot) => (!best || distance(spot, middle) < distance(best, middle) ? spot : best),
    undefined,
  );
  let gap = 0;
  while (next && spots.length < count) {
    const spot: Point = next;
    spots.push(spot);
    gap = 0;
    next = undefined;
    body.forEach((other, i) => {
      const left = Math.min(gaps[i] ?? Infinity, distance(other, spot));
      gaps[i] = left;
      if (left <= gap) return;
      gap = left;
      next = other;
    });
  }
  return { spots, gap };
}

/** The pixels of a picture made this small, to look for something in it. */
export function shrink(
  canvas: OffscreenCanvas,
  picture: ImageBitmap,
  columns: number,
): Uint8ClampedArray {
  const rows = Math.max(1, Math.round((columns * picture.height) / picture.width));
  canvas.width = columns;
  canvas.height = rows;
  const pencil = canvas.getContext('2d', { willReadFrequently: true });
  if (!pencil) throw new Error('No canvas');
  pencil.drawImage(picture, 0, 0, columns, rows);
  return pencil.getImageData(0, 0, columns, rows).data;
}
