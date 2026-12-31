import type { Fade } from '../room/vanish';
import { boxOf, type Body, type Point } from './body';

/**
 * They leave in sand, in milliseconds since the seal. Crumbling begins at `from`, grains hit the floor around `stands`,
 * most of the body is gone by `fallen`, and by `still` the wind has swept the last grains away.
 */
export const LEAVES = { from: 150, stands: 520, breaks: 620, fallen: 1750, still: 2400 } as const;

/** They come back: wind blows sand in from both sides into a small pile by `piled`, rises into the body by `stands`, sheds from `opens`, and clears at `still`. */
export const RETURNS = { piled: 620, stands: 1220, opens: 1380, still: 2040 } as const;

/** The shader takes over rendering and dissolving the person cutout as soon as the cut settles. */
export const LEAVING: Fade = { settle: 150, hide: LEAVES.from, fade: 1, whole: LEAVES.still };

/**
 * The camera is under the sand from the moment when it sheds, so whoever emerges is already moving live.
 * The person of the cut is never seen.
 */
export const COMING_BACK: Fade = {
  settle: 150,
  hide: -1,
  fade: 1,
  whole: RETURNS.opens,
  ends: RETURNS.still,
};

/** Duration (ms) of the main silhouette erosion wave, starting at `LEAVES.from`. */
export const ERODE_SPAN = 1170;

/** Maximum erosion threshold (>1 so every pixel and noise offset fully dissolves). */
export const ERODE_MAX = 1.15;

/** Evaluates the exact silhouette erosion front at `timeSec` seconds since the seal. */
export function erodeAt(timeSec: number): number {
  const u = clamp((timeSec - LEAVES.from / 1000) / (ERODE_SPAN / 1000));
  return ERODE_MAX * smooth(u);
}

/**
 * Exact analytic inverse of `erodeAt`: returns the release time (seconds since seal) at which the
 * crumbling edge reaches `order` so GPU grains detach in lockstep with `sand.frag`.
 */
export function releaseTimeFor(order: number): number {
  const y = clamp(order / ERODE_MAX);
  const u = 0.5 - Math.sin(Math.asin(Math.min(1, Math.max(-1, 1 - 2 * y))) / 3);
  return LEAVES.from / 1000 + u * (ERODE_SPAN / 1000);
}

/** One moment of the granular sand transition. */
export interface Sand {
  /** Elapsed time since the seal, in seconds. */
  readonly time: number;
  /** Leaving erosion front (0 = intact person, >1.05 = completely dissolved). */
  readonly erode: number;
  /** Accumulated sand mound scale on the floor/desk line (0..1). */
  readonly pile: number;
  /** Monotonic mound buildup (0..1) that never shrinks during wind so settled grains do not drop to `y = 1.0`. */
  readonly pileBuild: number;
  /** Wind sweep progress clearing the resting mound (0..1). */
  readonly wind: number;
  /** Horizontal wind displacement across the floor. */
  readonly gust: number;
  /** Soft trailing dust veil strength during the active cascade (0..1). */
  readonly dust: number;
  /** Coming-back grain gathering progress (0..1). */
  readonly gather: number;
  /** Seconds since coming-back gravity shedding started (negative before `RETURNS.opens`). */
  readonly shed: number;
  /** How much the room of the cut covers the live camera (0..1). */
  readonly shut: number;
}

/** Wind sweep starts as the final streams settle on the floor. */
const BLOWS = LEAVES.fallen;

export function sandAt(since: number, leaving: boolean): Sand {
  if (leaving) return leaveAt(since);
  const { stands, opens, still } = RETURNS;
  // Beat 1: wind blows sand in from both sides to form a small pile.
  const wind = smooth(since / 180) * (1 - smooth((since - 460) / 280));
  const tWind = Math.min(since, 860) / 1000;
  const gust = 0.9 * tWind + 0.5 * tWind * tWind;
  const growPile = smooth((since - 160) / 480);
  // Beat 2: the pile rises and morphs into the person's sand silhouette.
  const gather = smooth((since - 520) / (stands - 520));
  const shrinkIntoBody = 1 - 0.6 * smooth((since - 660) / 520);
  // Beat 3: the sand silhouette sheds to reveal the live person.
  const shed = (since - opens) / 1000;
  const falling = clamp((since - opens) / (still - opens));
  const covers = 120;
  return {
    time: since / 1000,
    erode: 0,
    pile: growPile * shrinkIntoBody * (1 - smooth((falling - 0.1) / 0.65)),
    pileBuild: growPile,
    wind,
    gust,
    dust: 0.35 * Math.sin(Math.PI * clamp(since / still)),
    gather,
    shed,
    // Keep the room of the cut over the live camera until shedding opens, then fade it out smoothly before the last frame.
    shut:
      clamp((since - opens + COMING_BACK.settle + covers) / covers) *
      (1 - smooth((falling - 0.55) / 0.35)),
  };
}

function leaveAt(at: number): Sand {
  const { from, stands, fallen, still } = LEAVES;
  const erode = erodeAt(at / 1000);
  const grow = smooth((at - stands) / 1130);
  const wind = clamp((at - BLOWS) / (still - BLOWS));
  const blown = Math.max(0, at - BLOWS) / 1000;
  const recede = 1 - smooth((at - BLOWS) / (still - BLOWS - 50));
  const dust = smooth((at - from) / 260) * (1 - smooth((at - fallen) / (still - fallen)));
  return {
    time: at / 1000,
    erode,
    pile: grow * recede,
    pileBuild: grow,
    wind,
    gust: 0.7 * blown + 1.3 * blown * blown,
    dust,
    gather: 0,
    shed: -1,
    shut: 0,
  };
}

/** Where the person stands, in heights of the picture. */
export interface Stand {
  /** Its middle, on the floor. */
  readonly foot: Point;
  readonly tall: number;
  /** Half of how wide it is, in heights of itself. */
  readonly broad: number;
}

/** From here down, the picture cuts somebody and they go on under it. */
const CUT = 0.93;

/** Where to place the effect for somebody found in squares of this side. */
export function standOf(body: Body, square: number): Stand {
  const { left, right, top, bottom } = boxOf(body);
  const floor = bottom > CUT ? 1 : bottom + square / 2;
  // A square with only some hair does not count as somebody, and the effect has to cover there too.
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
 * others. With them, who wears black in a dark room also shows surface relief.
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
