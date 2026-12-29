import type { Point } from './body';
import { smooth } from './strike';

/** The most knots that lightning.frag takes. */
export const MOST = 256;

/** A bolt keeps its shape for this long, in milliseconds, and then it jumps to another one. */
export const JUMP = 50;

/** Where a line of light is broken. Distances are in heights of the picture. */
export interface Knot extends Point {
  readonly bright: number;
  /** Half of how thick it is in the middle, where it is white. */
  readonly thick: number;
}

export type Line = readonly Knot[];

/** Always the same luck for the same number: a line has to be the same one until it jumps. */
export function dice(seed: number): () => number {
  let luck = (Math.abs(Math.floor(seed)) % 2_147_483_646) + 1;
  const roll = () => (luck = (luck * 16_807) % 2_147_483_647) / 2_147_483_647;
  // Numbers that follow each other start almost the same.
  for (let i = 0; i < 4; i++) roll();
  return roll;
}

/** Breaks each piece of a line in two, away from the middle, so many times. The shorter it is, the less it moves. */
export function breakUp(
  line: readonly Point[],
  rough: number,
  times: number,
  random: () => number,
): Point[] {
  let points = [...line];
  for (let time = 0; time < times; time++) {
    points = points.flatMap((point, i) => {
      const next = points[i + 1];
      if (!next) return [point];
      const [x, y] = [next.x - point.x, next.y - point.y];
      const part = 0.3 + 0.4 * random();
      const aside = (random() - 0.5) * 2 * rough;
      return [point, { x: point.x + x * part - y * aside, y: point.y + y * part + x * aside }];
    });
  }
  return points;
}

/** The way of the bolt from the top of the picture, before it is broken, and which one it is. */
export interface Bolt {
  readonly way: readonly Point[];
  /** How long its branches are: 1 is what fits in a wide picture. */
  readonly size: number;
  readonly seed: number;
}

const BRANCHES = 8;

/** The bolt at this moment, down to `reach`: the line that goes all the way, and its branches. */
export function boltAt(
  { way, size, seed }: Bolt,
  { reach, bright, at }: { reach: number; bright: number; at: number },
): { main: Line; branches: Line[] } {
  const step = Math.floor(at / JUMP) + 1;
  // The way that it found stays, and only what is small in it jumps.
  const found = breakUp(way, 0.17, 2, dice(seed));
  const points = breakUp(found, 0.27, 2, dice(seed + 7919 * step));
  const seen = Math.max(2, Math.ceil(points.length * reach));
  const main = points.slice(0, seen).map((point) => ({ ...point, bright, thick: 0.0026 * bright }));
  const roll = dice(seed + 31);
  const branches = Array.from({ length: BRANCHES }, (_, i): Line => {
    const part = 0.08 + 0.74 * ((i + roll()) / BRANCHES);
    const start = points[Math.floor(part * points.length)];
    const angle = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.4 + 0.65 * roll());
    const long = size * (0.14 + 0.26 * roll()) * (1.2 - part);
    if (!start || part > reach) return [];
    const end = { x: start.x + Math.cos(angle) * long, y: start.y + Math.sin(angle) * long };
    const line = breakUp([start, end], 0.24, 3, dice(seed + 101 * i + 7919 * step));
    return line.map((point, j) => {
      const left = bright * (0.65 - 0.5 * (j / (line.length - 1)));
      return { ...point, bright: left, thick: 0.0016 * left };
    });
  });
  return { main, branches };
}

/** What is left in the air of a bolt, from 1 to nothing: it breaks into pieces, and each one goes away on its own. */
export function traceOf(line: Line, trace: number, seed: number): Line {
  const random = dice(seed + 57);
  return line.map(({ x, y }) => {
    const bright = 0.55 * smooth((trace * 1.3 - random()) / 0.3);
    return { x, y, bright, thick: 0.0011 * bright };
  });
}

/** What is thrown where the bolt lands. Speeds are in heights of the picture for each second. */
export interface Spark extends Point {
  readonly right: number;
  readonly down: number;
  /** How low it can fall. */
  readonly floor: number;
  readonly born: number;
  readonly life: number;
  readonly bright: number;
}

const GRAVITY = 6;

/** What is left of its speed after it hits the floor, down and to the side. */
const BOUNCE = { down: 0.45, right: 0.75, times: 3 };

/** How much of its way a spark leaves behind as light, in seconds. */
const TRAIL = 0.022;

/** A spark is a short line, from where it was a moment ago. */
export function sparkLine({ floor, born, life, bright, ...from }: Spark, now: number): Line {
  const part = (now - born) / life;
  if (part <= 0 || part >= 1) return [];
  let { x, y, right, down } = from;
  let left = (now - born) / 1000;
  for (let bounces = 0; ; bounces++) {
    const falls = (-down + Math.sqrt(down ** 2 + 2 * GRAVITY * Math.max(0, floor - y))) / GRAVITY;
    if (left <= falls) break;
    left -= falls;
    x += right * falls;
    y = floor;
    if (bounces === BOUNCE.times) {
      // It stays on the floor, and goes out there.
      down = right = left = 0;
      break;
    }
    down = -(down + GRAVITY * falls) * BOUNCE.down;
    right *= BOUNCE.right;
  }
  const fast = down + GRAVITY * left;
  const at = {
    x: x + right * left,
    y: Math.min(floor, y + down * left + (GRAVITY * left ** 2) / 2),
  };
  const seen = bright * (1 - part) ** 0.7 * smooth((1 - part) / 0.25);
  const thick = 0.0011 + 0.0016 * seen;
  // Where it is now goes first: once it stops both are the same place, and the program takes the light of the first one.
  return [
    { ...at, bright: seen, thick },
    { x: at.x - right * TRAIL, y: Math.min(floor, at.y - fast * TRAIL), bright: seen * 0.3, thick },
  ];
}

/** How many sparks, when, and how fast. None of them is seen after `until`. */
interface Burst {
  readonly count: number;
  readonly born: number;
  readonly until: number;
  readonly floor: number;
  readonly push: number;
}

/** Sparks that jump out of this place, up and to all sides. */
export function sparksFrom(
  { x, y }: Point,
  { count, born, until, floor, push }: Burst,
  random: () => number,
): Spark[] {
  return Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (random() - 0.5) * 3.6;
    const speed = push * (0.35 + 0.65 * random());
    const start = born + 90 * random();
    return {
      x,
      y,
      right: Math.cos(angle) * speed,
      down: Math.sin(angle) * speed,
      // Some are nearer than others, and land lower in the picture.
      floor: floor - 0.05 * random(),
      born: start,
      life: Math.min(520 + 520 * random(), until - start),
      bright: 0.55 + 0.45 * random(),
    };
  });
}

/** All of them for the program: x, y, how bright and how thick. A line ends in a knot that is not thick. */
export function knotsOf(lines: readonly Line[], sparks: readonly Line[]): number[] {
  const knots: number[][] = [];
  const add = (line: Line, warm: boolean) => {
    if (line.length < 2 || knots.length + line.length > MOST) return;
    line.forEach(({ x, y, bright, thick }, i) => {
      const isLast = i === line.length - 1;
      // Less than 0 is the sign of a spark, which has another colour.
      knots.push([x, y, bright, isLast ? 0 : warm ? -thick : Math.max(1e-5, thick)]);
    });
  };
  for (const line of lines) add(line, false);
  for (const line of sparks) add(line, true);
  return knots.flat();
}
