import type { Times } from '../room/vanish';
import { boxOf, type Body, type Point } from './body';

/** The person goes away while the smoke covers all of them, and comes back at the same moment of another cloud. */
export const COVERED: Times = { settle: 150, hide: 260, fade: 80, whole: 600 };

/** The most puffs that smoke.frag takes. */
export const MOST = 72;

/** One round piece of the cloud. Distances are in heights of the picture, and times in milliseconds. */
export interface Puff {
  readonly from: Point;
  readonly to: Point;
  /** Which way it goes when it has nothing left to cover. */
  readonly drift: Point;
  readonly radius: number;
  /** How much of it is already eaten when it comes out: what is thin has no round edge. */
  readonly thin: number;
  readonly born: number;
  readonly life: number;
  /** Over the others, the higher it is. */
  readonly depth: number;
}

/** A puff at one moment. `eaten` goes from 0, whole, to 1, nothing. */
export interface Seen extends Point {
  readonly radius: number;
  readonly eaten: number;
}

/** How many puffs cover somebody, and how many more come out of the sides. */
const COUNT = { cover: 40, sides: 14 };

/** Of its radius, how far from its middle a puff of smoke.frag hides all, also in its valleys. */
export const HIDES = 0.69;

/** What a puff moves while they change places, and the smallest one. */
const MARGIN = 0.03;
const SMALLEST = 0.13;

/** A cloud that comes out of somebody and covers all of them. */
export function burst(body: Body, born: number, random: () => number): Puff[] {
  const box = boxOf(body);
  const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const { spots, gap } = spread(body, middle, COUNT.cover);
  const radius = Math.max(SMALLEST, (gap + MARGIN) / HIDES);
  const between = (from: number, to: number) => from + (to - from) * random();

  const puff = (to: Point, size: number, life: number): Puff => {
    const away = { x: to.x - middle.x, y: to.y - middle.y };
    const far = Math.hypot(away.x, away.y) || 1;
    const push = between(0.08, 0.2);
    return {
      from: { x: middle.x + away.x * 0.5, y: middle.y + away.y * 0.5 },
      to,
      drift: { x: (away.x / far) * push, y: (away.y / far) * push * 0.6 - between(0.05, 0.14) },
      radius: size,
      thin: 0,
      born,
      life,
      depth: between(0, 0.6),
    };
  };

  const cover = spots.map((spot) => {
    // It opens from the top of the middle, where the log is seen falling.
    const low = (spot.y - box.top) / (box.bottom - box.top || 1);
    const aside = Math.min(1, Math.abs(spot.x - middle.x) / ((box.right - box.left) / 2 || 1));
    return puff(spot, radius * between(1, 1.2), 860 + 420 * low + 320 * aside + between(0, 180));
  });
  const sides = Array.from({ length: COUNT.sides }, (_, i) => {
    const angle = ((i + random()) / COUNT.sides) * 2 * Math.PI;
    const way = { x: Math.cos(angle), y: Math.sin(angle) };
    const reach = ({ x, y }: Point) => (x - middle.x) * way.x + (y - middle.y) * way.y;
    // From the edge of the body and not of its box, or it would float alone.
    const edge = body.reduce((best, spot) => (reach(spot) > reach(best) ? spot : best), middle);
    const to = { x: edge.x + way.x * radius * 0.6, y: edge.y + way.y * radius * 0.6 };
    return puff(to, radius * between(0.5, 0.85), between(700, 1200));
  });
  return [...cover, ...sides];
}

/** What something heavy throws to its sides when it lands. */
export function dust(foot: Point, width: number, born: number, random: () => number): Puff[] {
  return Array.from({ length: 10 }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const out = width * (0.5 + random() * 0.9);
    return {
      from: { x: foot.x + side * width * 0.3, y: foot.y },
      to: { x: foot.x + side * out, y: foot.y - width * 0.12 * random() },
      drift: { x: side * width * 0.5, y: -width * (0.1 + 0.25 * random()) },
      radius: width * (0.32 + 0.24 * random()),
      thin: 0.35,
      born,
      life: 500 + 350 * random(),
      depth: random() * 0.6,
    };
  });
}

/** Where a puff is at this moment, or nothing before it comes out and after it is gone. */
export function puffAt(puff: Puff, now: number): Seen | undefined {
  const age = now - puff.born;
  if (age < 0 || age >= puff.life) return undefined;
  // Out at once, and it only floats away when what it hides is not there anymore.
  const out = 1 - (1 - Math.min(1, age / 240)) ** 2.4;
  const float = floated(age);
  return {
    x: puff.from.x + (puff.to.x - puff.from.x) * out + puff.drift.x * float,
    y: puff.from.y + (puff.to.y - puff.from.y) * out + puff.drift.y * float,
    radius: puff.radius * (0.3 + 0.7 * out) * (1 + 0.35 * float),
    eaten: puff.thin + (1 - puff.thin) * smooth((age / puff.life - 0.4) / 0.6),
  };
}

/** How much of its way smoke has floated after this time, from 0 to 1. It starts slowly, and never ends. */
export function floated(age: number): number {
  return age ** 2 / (age ** 2 + 700 ** 2);
}

function smooth(part: number): number {
  const at = Math.min(1, Math.max(0, part));
  return at * at * (3 - 2 * at);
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
