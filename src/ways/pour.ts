import type { Fade } from '../room/vanish';
import { boxOf, type Body, type Point } from './body';
import { Field, type Drop } from './field';

/**
 * In milliseconds since the seal. Their picture trembles since `from`, turns into water between `turns` and `made`,
 * and the water lets go at `falls`. Most of it hits the floor at `lands`, and at `still` the last drop is dry.
 */
export const POUR = {
  from: 150,
  turns: 330,
  made: 720,
  falls: 860,
  lands: 1330,
  still: 2350,
} as const;

/**
 * Coming back is not the same from the end: a splash that goes backwards looks like a film that goes backwards. The water
 * `rises`, has their shape when it `stands`, and starts to be them when it `clears`. At `still` it does not tremble anymore.
 */
export const RISE = {
  from: 60,
  rises: 220,
  stands: 860,
  clears: 920,
  clear: 1290,
  still: 1400,
} as const;

export const LEAVING: Fade = { settle: 150, hide: POUR.from, fade: 1, whole: POUR.still };
/**
 * The camera takes the place of the room behind the water, which does not let anything be seen of it until it clears. So who
 * comes out of the water is how they are now, and the person of the cut is never seen.
 */
export const COMING_BACK: Fade = {
  settle: 150,
  hide: -1,
  fade: 1,
  whole: RISE.clears,
  ends: RISE.still,
};

/** How long the water takes to hide all of the picture before the camera is behind it. */
const SHUTS = 80;

/** In heights of the picture each second, each second. What is seen of a room is a little more than one metre high. */
export const GRAVITY = 7.2;

/** Where the water breaks: the lower edge of the picture. */
const FLOOR = 1.01;

/** How much later the feet let go than the head, in seconds. */
const LATE = 0.13;

/** One moment of the person, each from 0 to 1. */
export interface Moment {
  /** How much their picture trembles. */
  readonly tremble: number;
  /** How much of them is water, from the edge to the middle. */
  readonly made: number;
  /** How much the water has lost their shape. */
  readonly loose: number;
  /** How much what is around the water is only the room, so that nobody sees who is not where the cut was. */
  readonly shut: number;
}

export function momentAt(at: number, leaving: boolean): Moment {
  if (leaving) {
    return {
      tremble: smooth((at - POUR.from) / 260),
      made: smooth((at - POUR.turns) / (POUR.made - POUR.turns)),
      loose: smooth((at - POUR.falls) / 110),
      shut: 0,
    };
  }
  return {
    tremble: 1 - smooth((at - RISE.clears) / (RISE.still - 30 - RISE.clears)),
    made: 1 - smooth((at - RISE.clears) / (RISE.clear - RISE.clears)),
    loose: 1 - smooth((at - RISE.stands + 130) / 130),
    shut: smooth((at - RISE.clears + COMING_BACK.settle + SHUTS) / SHUTS),
  };
}

/** A part of the person, as water. */
interface Part extends Point {
  readonly deep: number;
  readonly white: number;
  /** Where it goes in the column that falls, from its middle. */
  readonly aside: number;
  /** How many times wider than its line of them the column is. Where they are thin, each part has to cover more. */
  readonly wider: number;
  /** How far down of the person it is, from 0 to 1, with a little luck. */
  readonly low: number;
}

/** Water that jumps when the column hits the floor. The time is in seconds since the water lets go. */
interface Jump {
  readonly x: number;
  readonly vx: number;
  readonly vy: number;
  readonly born: number;
  readonly radius: number;
  readonly white: number;
}

/** A drop that the top of the water leaves behind, and that falls after it. */
interface Late extends Point {
  readonly vy: number;
  readonly radius: number;
  /** In seconds since the water lets go. */
  readonly goes: number;
}

/** A drop that lands on the glass of the camera. Times are in milliseconds since the seal. */
interface Wet extends Point {
  readonly radius: number;
  readonly hits: number;
  readonly dries: number;
  /** How fast it runs down. Most of them stay where they are. */
  readonly runs: number;
}

export interface Water {
  readonly parts: readonly Part[];
  readonly late: readonly Late[];
  readonly jumps: readonly Jump[];
  readonly wet: readonly Wet[];
  /** How wide the picture is here. The squares are whole, so it is almost what the one that is painted has. */
  readonly wide: number;
  readonly middle: number;
  /** Half as wide as the column. */
  readonly thick: number;
  /** How far the furthest side of the picture is from the middle. */
  readonly far: number;
  /** How far the parts are from each other. */
  readonly apart: number;
}

/** How many drops of water.frag can be on the glass. */
export const WET = 14;

/** The crown is made of jets, each one of many parts that follow each other, and there are loose drops around it. */
const CROWN = { jets: 48, parts: 10 } as const;
const SPRAY = 160;

/** When the last of them has to be down again, in seconds since the water lets go: a drop never goes away in the air. */
const LAST = (POUR.still - POUR.falls) / 1000 - 0.08;

/** How many drops are left behind by the water that falls. */
const LEFT = 60;

/** The water on the floor runs away to both sides, each one of this many parts, and comes back from there. */
const FLAT = 30;

/** How large each part is, in squares: enough to leave no holes between them. All of them together are this deep. */
const SIZE = 2.5;
const TOGETHER = (Math.PI / 3) * SIZE ** 2;

/** How far the person goes on out of the picture, in squares, or the water would end in a line before its edge. */
const OUTSIDE = 3;

/** Turns somebody into water. The picture where they were found has this many squares. */
export function melt(body: Body, columns: number, rows: number, random: () => number): Water {
  const between = (from: number, to: number) => from + (to - from) * random();
  const square = 1 / rows;
  const wide = columns / rows;
  const { top, bottom } = boxOf(body);
  const middle = body.reduce((sum, { x }) => sum + x, 0) / body.length;
  const deeps = deepOf(body, columns, rows);
  // Each line of them opens or closes until it is as wide as the column.
  const lines = new Map<number, { left: number; right: number }>();
  for (const { x, y } of body) {
    const row = Math.floor(y * rows);
    const { left, right } = lines.get(row) ?? { left: x, right: x };
    lines.set(row, { left: Math.min(left, x), right: Math.max(right, x) });
  }
  const mean = body.length / lines.size / rows / 2;
  const thick = clamp(mean * 0.62, 0.07, 0.3);

  // Water that is near goes together, in strands. With luck of its own for each part, it would look like popcorn.
  const [here, there] = [random() * 7, random() * 7];
  const strand = (x: number, y: number) =>
    0.6 * Math.sin(x * 17 + here + 2 * Math.sin(y * 5 + there)) +
    0.4 * Math.sin(x * 41 + there - y * 6);
  const parts = body.flatMap(({ x, y }, i): Part[] => {
    const { left = x, right = x } = lines.get(Math.floor(y * rows)) ?? {};
    const half = (right - left) / 2 + square / 2;
    const wider = clamp(thick / half, 1, 2.2);
    const one = (at: Point): Part => ({
      ...at,
      deep: (deeps[i] ?? 0) / TOGETHER,
      white: Math.max(0, strand(x * 1.7, y)) ** 2,
      aside: ((x - (left + right) / 2) / half) * thick * (1 + 0.16 * strand(y, x)),
      wider,
      low: (y - top) / (bottom - top || 1) + 0.11 * strand(x, y) + between(0, 0.08),
    });
    const parts = [one({ x, y })];
    for (let far = 1; far <= OUTSIDE; far++) {
      const out = far * square;
      if (x < square) parts.push(one({ x: x - out, y }));
      if (x > wide - square) parts.push(one({ x: x + out, y }));
      if (y < square) parts.push(one({ x, y: y - out }));
      if (y > 1 - square) parts.push(one({ x, y: y + out }));
    }
    return parts;
  });

  const late = Array.from({ length: LEFT }, (_, i): Late => {
    const goes = 0.07 + 0.32 * ((i + random()) / LEFT);
    return {
      x: middle + thick * between(-0.95, 0.95),
      // Where the top of the water is at that moment. It is slower than the water, or it would not be left behind.
      y: top + (GRAVITY / 2) * goes * goes,
      vy: GRAVITY * goes * between(0.1, 0.8),
      radius: 0.006 + 0.017 * random() ** 3,
      goes,
    };
  });

  // How long the head falls, in seconds: after that there is nothing left to splash.
  const long = Math.sqrt((2 * (FLOOR - top)) / GRAVITY);
  const crown = Array.from({ length: CROWN.jets }, (_, i): Jump[] => {
    // Around the foot of the column, seen almost from the floor.
    const angle = ((i + between(-0.3, 0.3)) / CROWN.jets) * 2 * Math.PI;
    // One in three goes high, and the others are the sheet between them.
    const strong = i % 3 === 0 ? between(2.1, 3.3) : between(1.3, 1.9);
    const x = middle + Math.cos(angle) * thick * between(0.85, 1);
    const out = Math.cos(angle) + between(-0.15, 0.15);
    const starts = 0.5 * long + between(0, 0.06);
    return Array.from({ length: CROWN.parts }, (_, k) => {
      const part = k / (CROWN.parts - 1);
      // What comes out later is slower, so a jet gets longer and thinner until it breaks.
      const push = strong * (1 - 0.42 * part) * between(0.97, 1.03);
      return {
        x,
        vx: out * push * 0.46,
        vy: -push,
        born: starts + part * 0.5 * long,
        // The side of the crown that is nearer is seen larger, and the first drop of a jet is a round one.
        radius: (0.017 + (k === 0 ? 0.008 : 0)) * (1 + 0.3 * Math.sin(angle)) * between(0.85, 1.15),
        white: part * random(),
      };
    });
  });
  const spray = Array.from({ length: SPRAY }, (_, i): Jump => {
    const angle = i * 2.39996;
    const born = 0.08 + (long - 0.05) * Math.sqrt((i + 0.5) / SPRAY);
    // The later, the faster it fell.
    const push = Math.min(GRAVITY * born * between(0.25, 0.98), (GRAVITY / 2) * (LAST - born));
    return {
      x: middle + Math.cos(angle) * thick,
      vx: Math.cos(angle) * push * between(0.2, 0.75),
      vy: -push,
      born,
      radius: 0.008 + 0.018 * random() ** 4,
      white: between(0.1, 0.9),
    };
  });
  const jumps = [...crown.flat(), ...spray];

  const wet = Array.from({ length: WET }, (_, i): Wet => {
    const hits = POUR.lands + between(-20, 330);
    return {
      x: ((i + random()) / WET) * wide,
      y: between(0.08, 0.86),
      radius: between(0.009, 0.03),
      hits,
      dries: between(POUR.still - 420, POUR.still - 200),
      runs: i % 3 === 0 ? between(0.3, 0.6) : 0,
    };
  });
  return {
    parts,
    late,
    jumps,
    wet,
    wide,
    middle,
    thick,
    far: Math.max(middle, wide - middle),
    apart: square,
  };
}

/** In how many squares the water is painted. */
const SQUARES = 40_000;

/** Where the water is painted: as wide as it was made, or it would be moved to a side of the person. */
export function fieldFor({ wide }: Water): Field {
  return new Field(wide, SQUARES);
}

/** All the water at this moment, also what fell out of the picture: the tail of a drop goes out after the drop. */
export function* dropsAt(water: Water, at: number, leaving: boolean): Generator<Drop> {
  const seconds = (at - (leaving ? POUR.falls : RISE.rises)) / 1000;
  for (const part of water.parts) {
    yield leaving ? fallen(water, part, seconds) : risen(water, part, seconds);
  }
  yield* flat(water, seconds, leaving);
  if (!leaving) return;
  for (const { x, y, vy, radius, goes } of water.late) {
    const age = seconds - goes;
    if (age <= 0) continue;
    const down = y + vy * age + (GRAVITY / 2) * age * age;
    yield { x, y: down, vx: 0, vy: vy + GRAVITY * age, radius, deep: 0.95, white: 0 };
  }
  for (const jump of water.jumps) {
    const drop = jumped(jump, seconds);
    if (drop) yield drop;
  }
}

/** How long the water takes to rise to the top of the head, in seconds. */
const UP = (RISE.stands - RISE.rises) / 1000 - 0.03;

/** For how long there is water on the floor before it rises, in seconds. */
const BEFORE = (RISE.rises - RISE.from) / 1000;

/** It lets go from the head to the feet, and falls faster and faster. */
function fallen(water: Water, part: Part, seconds: number): Drop {
  const age = Math.max(0, seconds - LATE * clamp(part.low, 0, 1));
  return placed(water, part, age, smooth(age / 0.34), 1);
}

/** It is thrown from the floor just as high as it has to go, so it gets there slowly. The feet are there first. */
function risen(water: Water, part: Part, seconds: number): Drop {
  const low = clamp(part.low, 0, 1);
  const age = Math.max(0, UP - 0.26 * low - seconds);
  // First a column, and then it opens into them.
  const opens = smooth((seconds - UP + 0.24 + 0.14 * low) / 0.24);
  return placed(water, part, age, 1 - opens, -1);
}

function placed(
  { middle, apart }: Water,
  part: Part,
  age: number,
  gathered: number,
  way: 1 | -1,
): Drop {
  return {
    x: part.x + (middle + part.aside - part.x) * gathered,
    y: part.y + (GRAVITY / 2) * age * age,
    vx: 0,
    vy: way * GRAVITY * age,
    radius: apart * SIZE * (1 + (part.wider * 1.2 - 1) * gathered),
    deep: part.deep,
    white: part.white * smooth(age / 0.3),
  };
}

/** A low wave on each side, that goes out when the column breaks on the floor, and comes in before it rises. */
function* flat({ middle, thick, far }: Water, seconds: number, leaving: boolean): Generator<Drop> {
  const age = leaving ? seconds - 0.24 : UP * 0.7 - seconds;
  if (age <= 0) return;
  const speed = far * (leaving ? 2.3 : 2.6);
  const [first, last] = [age * speed, Math.max(0, age - 0.34) * speed];
  // It gets low as it goes out. When it comes in, it rises from nothing at the sides of the picture.
  const grown = leaving ? Math.exp(-2.6 * age) : smooth((seconds + BEFORE) / 0.14);
  const high = 0.13 * smooth(age / 0.14) * grown;
  for (let i = 0; i < FLAT * 2; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const part = (Math.floor(i / 2) + 0.5) / FLAT;
    // Highest a little behind its front, and it gets thin at the other end.
    const hump =
      Math.sin(Math.PI * part ** 2.2) ** 0.7 * (0.8 + 0.2 * Math.sin(i * 1.3 + age * 21));
    yield {
      x: middle + side * (thick * 0.6 + last + (first - last) * part),
      y: 1.045 - high * hump,
      vx: side * speed,
      vy: 0,
      radius: 0.045,
      deep: 0.6,
      white: 0.5 * part ** 6,
    };
  }
}

function jumped({ x, vx, vy, born, radius, white }: Jump, seconds: number): Drop | undefined {
  const age = seconds - born;
  if (age <= 0) return undefined;
  const y = FLOOR + vy * age + (GRAVITY / 2) * age * age;
  return {
    x: x + vx * age,
    y,
    vx,
    vy: vy + GRAVITY * age,
    // The water comes apart in the air.
    radius: radius * (1 - 0.45 * smooth(age / 0.8)),
    deep: 0.95,
    white: white * (1 - 0.5 * smooth(age / 0.6)),
  };
}

/** All the drops on the glass, over a picture that is this wide. */
export function wetOver(water: Water, at: number, wide: number): number[] {
  return water.wet.flatMap((one) => {
    const [x = 0, ...rest] = wetAt(one, at);
    return [(x * wide) / water.wide, ...rest];
  });
}

/** Where a drop on the glass is, how large, and how long its tail: four numbers. Nothing before it lands. */
export function wetAt({ x, y, radius, hits, dries, runs }: Wet, at: number): number[] {
  const age = (at - hits) / 1000;
  if (age <= 0) return [x, y, 0, 0];
  // It stops and goes on, as water does on a window.
  const going = Math.max(0, age - 0.12);
  const run = runs * (going + 0.05 * Math.sin(going * 17));
  const size = Math.min(1, age / 0.05) * (1 + 0.35 * Math.exp(-age / 0.05));
  return [
    x,
    y + run,
    radius * size * (1 - smooth((at - dries) / 200)),
    runs * 3 * smooth(going / 0.3),
  ];
}

/** The squares around one, as they are read, with itself in the middle. */
const AROUND = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((right) => [down, right] as const));

/** How deep each square of somebody is: the further from their edge, the deeper. The edge of the picture is not theirs. */
function deepOf(body: Body, columns: number, rows: number): number[] {
  const far = new Float32Array(columns * rows);
  const place = ({ x, y }: Point) => Math.floor(y * rows) * columns + Math.floor(x * rows);
  for (const spot of body) far[place(spot)] = Infinity;
  const look = (row: number, column: number, steps: readonly (readonly [number, number])[]) => {
    const i = row * columns + column;
    for (const [down, right] of steps) {
      const [y, x] = [row + down, column + right];
      if (y < 0 || y >= rows || x < 0 || x >= columns) continue;
      const near = (far[y * columns + x] ?? 0) + Math.hypot(down, right);
      if (near < (far[i] ?? 0)) far[i] = near;
    }
  };
  // Once from each corner, each square asks the ones that already know.
  const [before, after] = [AROUND.slice(0, 4), AROUND.slice(5)];
  for (let i = 0; i < far.length; i++) look(Math.floor(i / columns), i % columns, before);
  for (let i = far.length - 1; i >= 0; i--) look(Math.floor(i / columns), i % columns, after);
  let deep = far.map((one) => (one > 0 ? 0.4 + 0.75 * (1 - Math.exp(-one / rows / 0.12)) : 0));
  // The lines that are as far from one edge as from the other would be seen as folds.
  for (let i = 0; i < 5; i++) deep = soften(deep, columns);
  return body.map((spot) => deep[place(spot)] ?? 0);
}

/** Each square of somebody takes the mean of the ones around it that are also theirs. */
function soften(deep: Float32Array<ArrayBuffer>, columns: number): Float32Array<ArrayBuffer> {
  return deep.map((one, i) => {
    if (one === 0) return 0;
    let [sum, count] = [0, 0];
    for (const [down, right] of AROUND) {
      const x = (i % columns) + right;
      const near = x < 0 || x >= columns ? 0 : (deep[i + down * columns + right] ?? 0);
      if (near === 0) continue;
      sum += near;
      count++;
    }
    return sum / count;
  });
}

function smooth(part: number): number {
  const at = clamp(part, 0, 1);
  return at * at * (3 - 2 * at);
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}
