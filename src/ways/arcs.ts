import type { Body, Point } from './body';
import { breakUp, dice, JUMP, type Line } from './bolt';
import { smooth } from './strike';

/** Who the arcs run over. */
export interface Target {
  /** The spots of them that are near their edge. */
  readonly rim: Body;
  readonly edge: Edge;
  /** How large they are: 1 is as high as the picture. */
  readonly size: number;
}

export function targetOf(body: Body, edge: Edge, size: number): Target {
  const rim = body.filter((spot) => outOf(edge, spot).far > -2.5 / edge.rows);
  return { rim: rim.length > 0 ? rim : body, edge, size };
}

/** A small bolt, which runs over somebody for a moment. */
export interface Arc {
  readonly way: readonly Point[];
  readonly size: number;
  readonly born: number;
  readonly life: number;
  readonly bright: number;
  readonly seed: number;
}

/** When there are arcs, in milliseconds, and how many. */
export interface Span {
  readonly from: number;
  readonly until: number;
  readonly count: number;
}

/** One of them at this moment: it runs from one end of its way to the other. */
export function arcLine({ way, size, born, life, bright, seed }: Arc, now: number): Line {
  const part = (now - born) / life;
  if (part <= 0 || part >= 1) return [];
  const random = dice(seed + 7919 * Math.floor((now - born) / JUMP + 1));
  const aside = () => (random() - 0.5) * 0.022 * size;
  // Its ends stay where they are, and the rest moves aside.
  const moved = way.map((point, i) =>
    i === 0 || i === way.length - 1 ? point : { x: point.x + aside(), y: point.y + aside() },
  );
  const points = breakUp(moved, 0.3, 1, random);
  const [tail, head] = [smooth((part - 0.45) / 0.55), smooth(part / 0.4)];
  return points.flatMap((point, i) => {
    const at = i / (points.length - 1);
    if (at < tail - 0.08 || at > head + 0.08) return [];
    // Thinner at both ends of what is seen of it.
    const near = smooth(Math.min(at - tail + 0.12, head + 0.12 - at) / 0.25);
    const seen = bright * (0.35 + 0.65 * near) * (1 - smooth((part - 0.7) / 0.3));
    return [{ ...point, bright: seen, thick: 0.0013 * seen }];
  });
}

/** Arcs over somebody, more and more of them. */
export function arcsOver(
  target: Target,
  { from, until, count }: Span,
  random: () => number,
): Arc[] {
  const ways = [alongEdge, alongEdge, across, away] as const;
  return Array.from({ length: count }, (_, i) => {
    const part = (i + random()) / count;
    const way = ways[Math.floor(random() * ways.length)] ?? alongEdge;
    return {
      way: way(target, random),
      size: target.size,
      born: from + (until - from) * part ** 0.65,
      life: 130 + 110 * random(),
      bright: 0.55 + 0.45 * part * random() + 0.2 * part,
      seed: Math.floor(random() * 1e6),
    };
  });
}

/**
 * Electric arcs that streak inward from both lower sides toward the person's base, plus crossing arcs
 * along the bottom center, charging the impact spot before the vertical bolt lands.
 */
export function arcsConverge(
  foot: Point,
  { wide, half, size }: { wide: number; half: number; size: number },
  { from, until, count }: Span,
  random: () => number,
): Arc[] {
  const clampTo = (value: number, low: number, high: number) =>
    Math.min(high, Math.max(low, value));
  const span = Math.max(0, until - from - 80);
  return Array.from({ length: count }, (_, i) => {
    const part = (i + random()) / count;
    const side = i % 2 === 0 ? -1 : 1;
    const isBottomCross = i % 4 === 3;
    let start: Point;
    let end: Point;
    let mid: Point;
    if (isBottomCross) {
      start = {
        x: clampTo(foot.x - side * (0.14 + 0.18 * random()) * half, 0.02, wide - 0.02),
        y: clampTo(foot.y - (0.02 + 0.07 * random()) * size, 0.35, foot.y),
      };
      end = {
        x: clampTo(foot.x + side * (0.14 + 0.18 * random()) * half, 0.02, wide - 0.02),
        y: clampTo(foot.y - (0.02 + 0.07 * random()) * size, 0.35, foot.y),
      };
      mid = {
        x: (start.x + end.x) / 2,
        y: clampTo((start.y + end.y) / 2 + (random() - 0.5) * 0.07 * size, 0.3, foot.y),
      };
    } else {
      start = {
        x: clampTo(
          foot.x + side * (half + (0.18 + 0.45 * random()) * Math.max(0.4, wide * 0.5)),
          0.02,
          wide - 0.02,
        ),
        y: clampTo(foot.y - (0.04 + 0.36 * random()) * size, 0.25, foot.y),
      };
      end = {
        x: clampTo(foot.x + side * (0.03 + 0.24 * random()) * half, 0.02, wide - 0.02),
        y: clampTo(foot.y - (0.02 + 0.14 * random()) * size, 0.35, foot.y),
      };
      mid = {
        x: (start.x + end.x) / 2,
        y: clampTo(start.y * 0.45 + end.y * 0.55 + (random() - 0.3) * 0.03 * size, 0.25, foot.y),
      };
    }
    return {
      way: breakUp([start, mid, end], isBottomCross ? 0.22 : 0.18, 1, random),
      size,
      born: from + span * part ** 0.7,
      life: 140 + 100 * random(),
      bright: 0.7 + 0.45 * part,
      seed: Math.floor(random() * 1e6),
    };
  });
}

/** Arcs that still jump on the floor where somebody was, fewer and fewer. `half` is how far to each side. */
export function arcsLeft(
  foot: Point,
  { half, size }: { half: number; size: number },
  { from, until, count }: Span,
  random: () => number,
): Arc[] {
  return Array.from({ length: count }, (_, i) => {
    const start = { x: foot.x + (random() - 0.5) * 1.5 * half, y: foot.y - 0.02 * random() };
    const angle = -Math.PI * random();
    const long = size * (0.1 + 0.16 * random());
    const end = { x: start.x + Math.cos(angle) * long, y: start.y + Math.sin(angle) * long * 0.8 };
    return {
      way: breakUp([start, end], 0.3, 2, random),
      size,
      born: from + (until - from) * ((i + random()) / count) ** 1.5,
      life: 110 + 110 * random(),
      bright: 0.95 - 0.5 * (i / count),
      seed: Math.floor(random() * 1e6),
    };
  });
}

/** Along the edge of somebody, one step after the other. */
function alongEdge({ rim, edge, size }: Target, random: () => number): Point[] {
  const side = random() < 0.5 ? -1 : 1;
  let at = someEdge(rim, edge, random);
  const way = [at];
  const steps = 6 + Math.floor(random() * 5);
  for (let i = 0; i < steps; i++) {
    const long = size * (0.026 + 0.022 * random());
    at = toEdge(edge, aside(edge, at, long * side), size * 0.014 * random());
    way.push(at);
  }
  return way;
}

/** Over them, from one place of the edge to another. */
function across({ rim, edge, size }: Target, random: () => number): Point[] {
  const start = someEdge(rim, edge, random);
  const far = ({ x, y }: Point) => Math.hypot(x - start.x, y - start.y) / size;
  const others = rim.filter((spot) => far(spot) > 0.14 && far(spot) < 0.5);
  const end = someEdge(others.length > 0 ? others : rim, edge, random);
  return breakUp([start, end], 0.18, 2, random);
}

/** Out into the air, and back to another place of the edge. */
function away({ rim, edge, size }: Target, random: () => number): Point[] {
  const start = someEdge(rim, edge, random);
  const { out } = outOf(edge, start);
  const side = random() < 0.5 ? -1 : 1;
  const end = toEdge(edge, aside(edge, start, side * size * (0.07 + 0.1 * random())), 0);
  const long = size * (0.05 + 0.09 * random());
  const top = {
    x: (start.x + end.x) / 2 + out.x * long,
    y: (start.y + end.y) / 2 + out.y * long,
  };
  return breakUp([start, top, end], 0.24, 2, random);
}

/** A place of the edge, near one of these spots. */
function someEdge(spots: Body, edge: Edge, random: () => number): Point {
  return toEdge(edge, spots[Math.floor(random() * spots.length)] ?? { x: 0, y: 0 }, 0.004);
}

/** The nearest place that is this far out of somebody. */
function toEdge(edge: Edge, spot: Point, lift: number): Point {
  const { far, out } = outOf(edge, spot);
  return { x: spot.x - out.x * (far - lift), y: spot.y - out.y * (far - lift) };
}

/** This far to one side, for who looks out of somebody. */
function aside(edge: Edge, { x, y }: Point, long: number): Point {
  const { out } = outOf(edge, { x, y });
  return { x: x - out.y * long, y: y + out.x * long };
}

/** How opaque a square has to be, from 0 to 255, to be inside. */
const INSIDE = 110;

/** How far each square of a small picture is from the edge of somebody, in heights of it. It is less than 0 inside. */
export interface Edge {
  /** How wide the picture is. Its squares are not exactly as wide as high. */
  readonly wide: number;
  readonly columns: number;
  readonly rows: number;
  readonly far: Float32Array;
}

export function edgeOf(rgba: Uint8ClampedArray, columns: number, wide: number): Edge {
  const rows = rgba.length / 4 / columns;
  const square = wide / columns;
  const alpha = (x: number, y: number) => rgba[(y * columns + x) * 4 + 3] ?? 0;
  const nearest = new Array<Point | undefined>(columns * rows).fill(undefined);
  const from = (x: number, y: number, to: Point) =>
    Math.hypot((x + 0.5) * square - to.x, (y + 0.5) / rows - to.y);
  const offer = (x: number, y: number, point: Point | undefined) => {
    const i = y * columns + x;
    const now = nearest[i];
    if (point && (!now || from(x, y, point) < from(x, y, now))) nearest[i] = point;
  };

  // The edge is between two squares, nearer to the one that is more like it.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      for (const [right, down] of [
        [1, 0],
        [0, 1],
      ] as const) {
        if (x + right >= columns || y + down >= rows) continue;
        const [one, other] = [alpha(x, y), alpha(x + right, y + down)];
        if (one < INSIDE === other < INSIDE) continue;
        const part = 0.5 + (INSIDE - one) / (other - one);
        const point = {
          x: (x + (right ? part : 0.5)) * square,
          y: (y + (down ? part : 0.5)) / rows,
        };
        offer(x, y, point);
        offer(x + right, y + down, point);
      }
    }
  }

  // Each square asks the ones around it, first from one corner to the other and then back.
  const ask = (x: number, y: number, right: number, down: number) => {
    const [column, row] = [x + right, y + down];
    if (column < 0 || column >= columns || row < 0 || row >= rows) return;
    offer(x, y, nearest[row * columns + column]);
  };
  for (const way of [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      const y = way < 0 ? j : rows - 1 - j;
      for (let i = 0; i < columns; i++) {
        const x = way < 0 ? i : columns - 1 - i;
        for (const right of [-1, 0, 1]) ask(x, y, right, way);
        ask(x, y, way, 0);
      }
      for (let i = 0; i < columns; i++) {
        const x = way < 0 ? columns - 1 - i : i;
        ask(x, y, -way, 0);
      }
    }
  }

  const far = Float32Array.from(nearest, (point, i) => {
    const [x, y] = [i % columns, Math.floor(i / columns)];
    // Somebody who fills all of the picture has no edge.
    return (alpha(x, y) < INSIDE ? 1 : -1) * (point ? from(x, y, point) : 1);
  });
  return { wide, columns, rows, far: soften(soften(far, columns), columns) };
}

/** Each square with the ones around it, or what goes around somebody at some distance would be seen as a row of arches. */
function soften(far: Float32Array, columns: number): Float32Array {
  return far.map((here, i) => {
    const x = i % columns;
    const sides = [
      x > 0 ? far[i - 1] : undefined,
      x < columns - 1 ? far[i + 1] : undefined,
      far[i - columns],
      far[i + columns],
    ];
    return sides.reduce<number>((sum, side) => sum + (side ?? here), here * 2) / 6;
  });
}

/** How far this place is from the edge, and which way is out. */
export function outOf(
  { wide, columns, rows, far }: Edge,
  { x, y }: Point,
): { far: number; out: Point } {
  const read = (column: number, row: number) => {
    const inside = (at: number, count: number) => Math.min(count - 1, Math.max(0, at));
    return far[inside(row, rows) * columns + inside(column, columns)] ?? 0;
  };
  const [across, down] = [(x / wide) * columns - 0.5, y * rows - 0.5];
  const [left, top] = [Math.floor(across), Math.floor(down)];
  const [u, v] = [across - left, down - top];
  const [a, b] = [read(left, top), read(left + 1, top)];
  const [c, d] = [read(left, top + 1), read(left + 1, top + 1)];
  const slope = {
    x: ((b - a) * (1 - v) + (d - c) * v) * (columns / wide),
    y: ((c - a) * (1 - u) + (d - b) * u) * rows,
  };
  const long = Math.hypot(slope.x, slope.y) || 1;
  return {
    far: (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v,
    out: { x: slope.x / long, y: slope.y / long },
  };
}
