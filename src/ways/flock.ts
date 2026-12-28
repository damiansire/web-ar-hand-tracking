import type { Times } from '../room/vanish';
import { boxOf, spread, type Body, type Point } from './body';

/**
 * They come apart from the feet to the head, in milliseconds since the seal. Until `from` nothing of them is missing,
 * and at `until` nothing of them is left. The last crow is gone at `still`.
 */
export const APART = { from: 450, until: 1700, still: 3100 } as const;

/** Back is the same from the end, and faster: nobody wants to wait to be there. */
export const HURRY = 1.25;

/** The person is taken away piece by piece by who paints the crows, and not all at once. */
export const TORN: Times = { settle: 150, hide: APART.from, fade: 1, whole: APART.still };
export const GATHERED: Times = {
  settle: 150,
  hide: APART.from / HURRY,
  fade: 1,
  whole: APART.still / HURRY,
};

/** A piece of the person that turns into a crow. Distances are in heights of the picture. */
export interface Piece extends Point {
  /** When it starts to be missing. */
  readonly torn: number;
  readonly crow: Crow;
  /** Some of them also lose one. */
  readonly feather?: Feather | undefined;
}

export interface Feather {
  /** Half as long as it is. */
  readonly size: number;
  readonly angle: number;
  readonly spin: number;
  /** How far it falls in one second, and how far it swings to each side. */
  readonly fall: number;
  readonly swing: number;
}

export interface Crow {
  /** Half of its open wings, when it leaves. */
  readonly size: number;
  /** How many times larger it is at the end: the ones that come to the camera grow a lot. */
  readonly near: number;
  /** Which way it goes, and how much that changes until the end. */
  readonly angle: number;
  readonly bend: number;
  readonly far: number;
  readonly life: number;
  /** Beats of its wings in its whole way, and where in the beat it starts. */
  readonly beats: number;
  readonly phase: number;
}

/** A crow at one moment. */
export interface Flying extends Point {
  readonly size: number;
  readonly angle: number;
  /** How much it leans to a side in its turn, from -1 to 1. */
  readonly lean: number;
  readonly phase: number;
  readonly seen: number;
}

export interface Flock {
  readonly pieces: readonly Piece[];
  /** With holes of this size in each piece, nothing of the person is left. */
  readonly radius: number;
}

/** What a crow has of its own, and where it goes comes from where its piece was. */
type Way = Pick<Crow, 'angle' | 'bend' | 'far'>;

const PIECES = 130;

/** How long a hole takes to be whole, and how long before it the piece is already black. */
export const HOLE = { grow: 170, dark: 190 } as const;

/** How many crows fly to the camera, and how many pieces lose a feather: one of each this many. */
const HEROES = 13;
const FEATHERS = 4;

/** What a hole covers more than it has to, because its edge is not a circle. */
const MARGIN = 0.02;

/** Every piece of somebody, and the crow that each one turns into. `wide` is how wide the picture is, in its heights. */
export function takeApart(body: Body, wide: number, random: () => number): Flock {
  const box = boxOf(body);
  const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const { spots, gap } = spread(body, middle, PIECES);
  const between = (from: number, to: number) => from + (to - from) * random();
  const tall = box.bottom - box.top || 1;
  // The last hole has to be whole at the end.
  const span = APART.until - HOLE.grow - APART.from - HOLE.dark;
  const pieces = spots.map((spot, i): Piece => {
    const high = (box.bottom - spot.y) / tall;
    const torn = APART.from + HOLE.dark + span * Math.min(1, high * 0.86 + between(0, 0.14));
    const isHero = i % HEROES === HEROES - 1;
    // Away from the middle, and more up than down: they are leaving.
    const angle = Math.atan2(
      spot.y - middle.y - 0.35 * tall,
      spot.x - middle.x + between(-0.1, 0.1),
    );
    const life = Math.min(APART.still - torn, between(1000, 1500));
    const size = between(0.055, 0.1);
    const near = isHero ? between(5, 8) : between(1.1, 1.9);
    // The ones that come to the camera cross in front of it.
    const across = Math.atan2(0.45 - spot.y, wide / 2 - spot.x);
    const way = {
      angle: (isHero ? across : angle) + between(-0.5, 0.5),
      bend: between(-1.1, 1.1),
    };
    return {
      ...spot,
      torn,
      crow: {
        size,
        near,
        ...way,
        // A crow that disappears in the air is a ghost.
        far: farOut(spot, way, size * near, wide),
        life,
        beats: (life / 1000) * between(3.2, 4.6),
        phase: random(),
      },
      feather:
        i % FEATHERS === 0
          ? {
              size: between(0.016, 0.034),
              angle: between(0, 2 * Math.PI),
              spin: between(-2.4, 2.4),
              fall: between(0.16, 0.34),
              swing: between(0.015, 0.05),
            }
          : undefined,
    };
  });
  return { pieces, radius: gap + MARGIN };
}

/** How far it has to fly until all of it is out of the picture. */
function farOut(from: Point, way: Omit<Way, 'far'>, size: number, wide: number): number {
  let far = 0.9;
  for (; far < 4; far += 0.1) {
    const { x, y } = flownFrom(from, { ...way, far }, 1);
    if (x < -size || x > wide + size || y < -size || y > 1 + size) break;
  }
  return far;
}

/** Where it is after this part of its way. Who turns all the time the same goes along a part of a circle. */
function flownFrom({ x, y }: Point, { angle, bend, far }: Way, part: number) {
  const now = angle + bend * part;
  const reach = far / (bend || 1e-6);
  return {
    x: x + (Math.sin(now) - Math.sin(angle)) * reach,
    y: y - (Math.cos(now) - Math.cos(angle)) * reach,
    angle: now,
  };
}

/** How much of a piece is missing, and how black what is left of it is, from 0 to 1. */
export function wearAt({ torn }: Piece, at: number): { hole: number; dark: number } {
  return {
    hole: clamp((at - torn) / HOLE.grow),
    dark: clamp((at - torn + HOLE.dark) / HOLE.dark),
  };
}

/** Nothing before it leaves, and after it is gone. */
export function crowAt(piece: Piece, at: number): Flying | undefined {
  const { crow, torn } = piece;
  // It opens its wings while its piece turns black.
  const age = at - torn + HOLE.dark * 0.6;
  if (age <= 0 || age >= crow.life) return undefined;
  const part = age / crow.life;
  // Slowly at first: it is heavy.
  const gone = part * (0.35 + 0.65 * part);
  return {
    ...flownFrom(piece, crow, gone),
    size: crow.size * Math.min(1, 0.45 + age / 260) * (1 + (crow.near - 1) * part * part),
    lean: crow.bend * 0.45,
    phase: crow.phase + crow.beats * part,
    seen: Math.min(1, age / 70),
  };
}

/** A feather that falls from where its piece was, slower than a stone and from side to side. */
export function featherAt({ x, y, torn, feather }: Piece, at: number) {
  const age = (at - torn) / 1000;
  if (!feather || age <= 0) return undefined;
  const { size, angle, spin, fall, swing } = feather;
  const left = (APART.still - at) / 1000;
  return {
    x: x + swing * Math.sin(age * 3.4 + angle) - swing * Math.sin(angle),
    // It takes a moment to get its speed.
    y: y + fall * (age - 0.3 * (1 - Math.exp(-age / 0.3))),
    size,
    angle: angle + spin * age,
    // It turns around itself, and from its side it is thin.
    wide: 0.35 + 0.65 * Math.abs(Math.cos(age * 2.2 + angle)),
    seen: clamp(Math.min(age / 0.1, left / 0.5)),
  };
}

/** How lit the eyes are, and how red everything is, from 0 to 1. The eyes go first. All ends before the crows are gone. */
export function redAt(at: number): { eyes: number; all: number } {
  return {
    eyes: smooth((at - 60) / 260),
    all: smooth((at - 240) / 320) * (1 - smooth((at - APART.until + 150) / 800)),
  };
}

function smooth(part: number): number {
  const at = clamp(part);
  return at * at * (3 - 2 * at);
}

function clamp(part: number): number {
  return Math.min(1, Math.max(0, part));
}
