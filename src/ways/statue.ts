import type { Fade } from '../room/vanish';
import { boxOf, type Body, type Point } from './body';

/**
 * They leave in sand, in milliseconds since the seal. It climbs them from `from`, all of them is a statue of sand at `stands`,
 * it falls from `breaks` to `fallen`, and at `still` the wind has taken the last of it.
 */
export const LEAVES = { from: 150, stands: 830, breaks: 1080, fallen: 1800, still: 2400 } as const;

/** They come back: the statue is whole at `stands`, starts to fall off them at `opens`, and nothing of it is left at `still`. */
export const RETURNS = { stands: 700, opens: 860, still: 1560 } as const;

/** The person goes away when the sand covers all of them. */
export const LEAVING: Fade = { settle: 150, hide: LEAVES.stands, fade: 80, whole: LEAVES.still };

/**
 * The camera is under the sand from the moment when it opens, so whoever comes out of the statue is already moving. The
 * person of the cut is never seen.
 */
export const COMING_BACK: Fade = {
  settle: 150,
  hide: -1,
  fade: 1,
  whole: RETURNS.opens,
  ends: RETURNS.still,
};

/** One moment of the sand. Distances are in heights of the person. */
export interface Sand {
  /** How much of them it has climbed, from 0 to 1, and how far up its grains have gone. */
  readonly climb: number;
  readonly carried: number;
  /** How far the cracks go, from 0 to 1. */
  readonly crack: number;
  /** How many of the edges between two pieces do not crack, from 0 to 1. */
  readonly joined: number;
  /** How much sand is loose on the statue, from 0 to 1, and how far it has fallen. */
  readonly loose: number;
  readonly dropped: number;
  /** How much of the statue is gone from the top, from 0 to 1, and how far the first grains have fallen. */
  readonly slump: number;
  readonly poured: number;
  /** How high the dune is. */
  readonly heap: number;
  /** How much of the dune the wind has taken, from 0 to 1, and how far it has carried its grains. */
  readonly wind: number;
  readonly gust: number;
  /** How long the statue has been falling off them, in seconds. Before that it is negative. */
  readonly opened: number;
  /** How much the room of the cut covers the camera, from 0 to 1. */
  readonly shut: number;
}

/** What falls and what the wind takes go faster and faster, in heights of the person and seconds. */
const FALLS = { speed: 1, grows: 5 };
const DROPS = { speed: 0.9, grows: 4 };
const WIND = { speed: 0.7, grows: 2.6 };

/** When the wind starts, a little before all has fallen. */
const BLOWS = LEAVES.fallen - 120;

/** Coming back, the sand puts the statue together as it fell, from the end and this many times faster. */
const FASTER = (LEAVES.still - LEAVES.breaks) / RETURNS.stands;

export function sandAt(since: number, leaving: boolean): Sand {
  if (leaving) return fallAt(since);
  const { stands, opens, still } = RETURNS;
  const built = fallAt(Math.max(LEAVES.breaks, LEAVES.still - since * FASTER));
  const opened = (since - opens) / 1000;
  const fallen = clamp((since - opens) / (still - opens));
  const covers = 120;
  return {
    ...built,
    crack: smooth((since - stands + 60) / (opens - stands + 60)),
    // It falls off in pieces, so all of them have to be seen before.
    joined: 0,
    loose:
      (0.4 * smooth((since - stands) / 100) + 0.6 * smooth(fallen * 6)) *
      (1 - smooth(fallen * 1.6 - 0.6)),
    dropped:
      (DROPS.speed * Math.max(0, since - stands)) / 1000 +
      (DROPS.grows / 2) * Math.max(0, opened) ** 2,
    heap: built.heap * (1 - smooth(fallen * 1.4 - 0.4)) + 0.07 * Math.sin(Math.PI * fallen) ** 2,
    opened,
    // Before the camera is under it. What is far from the person goes little by little, once they are out: the room of
    // the cut is a still picture, and at once it would be seen to change.
    shut:
      clamp((since - opens + COMING_BACK.settle + covers) / covers) *
      (1 - smooth((fallen - 0.6) / 0.35)),
  };
}

function fallAt(at: number): Sand {
  const { from, stands, breaks, fallen, still } = LEAVES;
  const climbed = clamp((at - from) / (stands - from));
  const fell = Math.max(0, at - breaks) / 1000;
  const slumped = clamp((at - breaks) / (fallen - breaks));
  const blown = Math.max(0, at - BLOWS) / 1000;
  return {
    climb: climbed,
    carried: 0.16 * (1 - (1 - climbed) ** 2),
    crack: smooth((at - stands - 40) / (breaks - stands)),
    joined: 0.42,
    loose: 0.4 * smooth((at - stands + 40) / 80) * (1 - smooth(slumped * 4)),
    dropped: (DROPS.speed * Math.max(0, at - stands + 40)) / 1000,
    slump: slumped ** 1.35,
    poured: FALLS.speed * fell + (FALLS.grows / 2) * fell ** 2,
    heap:
      0.1 * smooth((at - from) / 260) * (1 - 0.6 * smooth(climbed * 1.6 - 0.6)) +
      0.16 * smooth(slumped * 1.15 - 0.1),
    wind: clamp((at - BLOWS) / (still - BLOWS)),
    gust: WIND.speed * blown + (WIND.grows / 2) * blown ** 2,
    opened: -1,
    shut: 0,
  };
}

/** Where the statue is, in heights of the picture. */
export interface Stand {
  /** Its middle, on the floor. */
  readonly foot: Point;
  readonly tall: number;
  /** Half of how wide it is, in heights of itself. */
  readonly broad: number;
}

/** From here down, the picture cuts somebody and they go on under it. */
const CUT = 0.93;

/** Where to put the statue of somebody who was found in squares of this side. */
export function standOf(body: Body, square: number): Stand {
  const { left, right, top, bottom } = boxOf(body);
  const floor = bottom > CUT ? 1 : bottom + square / 2;
  // A square with only some hair does not count as somebody, and the sand has to get there too.
  const tall = floor - Math.max(0, top - 1.5 * square);
  return {
    foot: { x: body.reduce((sum, { x }) => sum + x, 0) / body.length, y: floor },
    tall,
    broad: (right - left + square) / 2 / tall,
  };
}

/** How opaque a pixel has to be, from 0 to 255, for its light to be the one of the person. */
const THERE = 200;

/**
 * The darkest and the brightest of somebody in a small picture, from 0 to 1, without the few that are far from the
 * others. With them, who wears black in a dark room is also carved in the sand.
 */
export function tonesOf(rgba: Uint8ClampedArray): readonly [number, number] {
  const tones: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    const [r = 0, g = 0, b = 0, there = 0] = rgba.subarray(i, i + 4);
    if (there >= THERE) tones.push((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
  }
  tones.sort((a, b) => a - b);
  const at = (part: number) => tones[Math.floor(part * (tones.length - 1))] ?? part;
  const [dark, bright] = [at(0.04), at(0.96)];
  // Somebody all of one colour is not carved by the noise of the camera.
  const LEAST = 0.15;
  const missing = Math.max(0, LEAST - (bright - dark)) / 2;
  return [dark - missing, bright + missing];
}

function smooth(part: number): number {
  const at = clamp(part);
  return at * at * (3 - 2 * at);
}

function clamp(part: number): number {
  return Math.min(1, Math.max(0, part));
}
