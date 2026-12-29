import type { Fade } from '../room/vanish';
import { boxOf, type Body, type Point } from './body';

/** The fire starts at `from`, nobody is left at `gone`, and at `still` the room is as it was. In milliseconds. */
export const BURN = { from: 200, gone: 1280, still: 2250 } as const;

/**
 * Coming back, a wall of flames hides all of them from `full` until `falls`, nothing burns after `out`, and the last
 * ember is off at `still`.
 */
export const FLARE = { full: 470, falls: 700, out: 1000, still: 1600 } as const;

/** The person goes away inside of the painting of the fire, and not all at once. */
export const LEAVING: Fade = { settle: 150, hide: BURN.from, fade: 1, whole: BURN.still };

/** The person, and then the camera, take the place of the room behind the wall. When it falls, it is the camera. */
export const COMING_BACK: Fade = {
  settle: 150,
  hide: 160,
  fade: 60,
  whole: FLARE.falls,
  ends: FLARE.still,
};

/** Heights of the person are from 0, at their feet, to 1. This is how much before or after the others some places burn. */
export const UNEVEN = 0.16;

/** How far down from its top the wall is not whole yet, in heights of the person. */
export const FRAYED = 0.3;

/** How many moments of the past fire.frag looks at, to know which flames are seen now. */
export const STEPS = 20;

/** How long a flame is seen after it leaves what burns, in milliseconds. */
const FLAME = 600;

/** How long a place burns once the edge went through it, in milliseconds. */
const BURNS = 420;

/** How far up the edge is, in heights of the person. */
export function edgeAt(at: number): number {
  // It goes on after the last of them: the smoke knows by it how long ago each place burned.
  const part = Math.max(0, (at - BURN.from) / (BURN.gone - BURN.from));
  return -UNEVEN + (1 + 2 * UNEVEN) * part;
}

/** How high the wall of flames is, in heights of the person. It goes down from their head, and there they are. */
export function wallAt(at: number, leaving: boolean): number {
  const [nothing, all] = [-UNEVEN - FRAYED, 1 + UNEVEN + FRAYED];
  if (leaving) return nothing;
  const rise = clamp((at - 150) / (FLARE.full - 150));
  const fall = clamp((at - FLARE.falls) / 330);
  return nothing + (all - nothing) * rise * (1 - fall);
}

/** What burns at one moment, in heights of the person: more and more from `low` to `high`, and nothing over it. */
export interface Burning {
  readonly low: number;
  readonly high: number;
  /** From 0 to 1. */
  readonly fuel: number;
}

export function burningAt(at: number, leaving: boolean): Burning {
  if (leaving) {
    // The floor goes on burning at first, or the fire would float.
    const floor = 0.9 * (1 - smooth((at - BURN.from - BURNS) / 500));
    const high = edgeAt(Math.min(at, BURN.gone)) + 0.04;
    return {
      // Never up to `high`, also when all is out: the program goes from one to the other.
      low: Math.min(edgeAt(at - BURNS) - floor, high - 0.1),
      high,
      fuel: smooth((at - BURN.from + 60) / 160) * (1 - smooth((at - BURN.gone) / 260)),
    };
  }
  const rise = 1 - (1 - clamp(at / FLARE.full)) ** 1.8;
  const fall = smooth((at - FLARE.falls) / 400);
  return {
    low: -2,
    // Some tongues go up before others, so this goes further than the person.
    high: -0.25 + 1.95 * rise * (1 - fall),
    fuel: smooth(at / 60) * (1 - smooth((at - FLARE.falls - 20) / (FLARE.out - FLARE.falls - 20))),
  };
}

/** What burned until this moment, from the last to the first: how many seconds ago, and what was burning then. */
export function pastAt(at: number, leaving: boolean): number[] {
  return Array.from({ length: STEPS }, (_, i) => {
    // Nearer to each other at first, where the flames are hotter and more is seen.
    const ago = FLAME * ((i + 0.5) / STEPS) ** 1.25;
    const { low, high, fuel } = burningAt(at - ago, leaving);
    return [ago / 1000, low, high, fuel];
  }).flat();
}

/** How much light the fire gives to the room, from 0 to 1. It trembles, but never as much as a flash. */
export function lightAt(at: number, leaving: boolean): number {
  const opens = leaving ? smooth((at - BURN.from) / 500) : smooth(at / FLARE.full);
  const closes = leaving ? (at - BURN.gone + 100) / 520 : (at - FLARE.falls - 50) / 370;
  const tremble = 0.5 * Math.sin(at / 47) + 0.6 * Math.sin(at / 71) + 0.3 * Math.sin(at / 31);
  return opens * (1 - smooth(closes)) * (0.9 + 0.07 * tremble);
}

/** How much smoke is left where they were. Whoever comes back has none in front of them. */
export function smokeAt(at: number, leaving: boolean): number {
  if (!leaving) return 0;
  const clears = (at - BURN.gone - 250) / (BURN.still - BURN.gone - 260);
  return smooth((at - BURN.from - 200) / 400) * (1 - smooth(clears));
}

/** The most embers that fire.frag takes. */
export const MOST = 64;

/** A crumb that burns and flies. Distances are in heights of the picture, and times in milliseconds. */
export interface Ember extends Point {
  readonly born: number;
  readonly life: number;
  /** How fast it goes up at first, and to the side. */
  readonly up: number;
  readonly aside: number;
  readonly sway: number;
  readonly phase: number;
  readonly radius: number;
}

/** They come out of what is burning at that moment. */
export function throwEmbers(body: Body, leaving: boolean, random: () => number): Ember[] {
  const { top, bottom } = boxOf(body);
  const tall = bottom - top || 1;
  const between = (from: number, to: number) => from + (to - from) * random();
  const [first, last, still] = leaving
    ? [BURN.from + 150, BURN.gone + 80, BURN.still]
    : [120, FLARE.falls + 250, FLARE.still];
  return Array.from({ length: MOST }, (_, i) => {
    const born = first + ((last - first) * (i + random())) / MOST;
    const { low, high } = burningAt(born, leaving);
    const burning = body.filter(({ y }) => {
      const place = (bottom - y) / tall;
      return place >= low && place <= high;
    });
    // Before the fire gets to them, out of their feet.
    const from = burning.length > 0 ? burning : body.filter(({ y }) => y === bottom);
    const { x, y } = from[Math.floor(random() * from.length)] ?? { x: 0, y: bottom };
    return {
      x,
      y,
      born,
      life: Math.min(between(450, 1100), still - born),
      up: between(0.5, 1.5) * (0.4 + 0.6 * tall),
      aside: between(-0.22, 0.22),
      sway: between(0.004, 0.022),
      phase: between(0, 2 * Math.PI),
      // Most are small, and a few are near the camera.
      radius: 0.002 + 0.005 * random() ** 3,
    };
  });
}

/** Where it is, and how hot from 0 to 1, or nothing before it comes out and after it is off. */
export function emberAt(ember: Ember, at: number): (Point & { readonly heat: number }) | undefined {
  const age = at - ember.born;
  if (age < 0 || age >= ember.life) return undefined;
  const seconds = age / 1000;
  // The air stops it little by little.
  const flown = (1 - Math.exp(-1.7 * seconds)) / 1.7;
  return {
    x: ember.x + ember.aside * flown + ember.sway * Math.sin(ember.phase + seconds * 11),
    y: ember.y - ember.up * flown,
    heat: smooth(age / 60) * (1 - age / ember.life) ** 0.8,
  };
}

function smooth(part: number): number {
  const at = clamp(part);
  return at * at * (3 - 2 * at);
}

function clamp(part: number): number {
  return Math.min(1, Math.max(0, part));
}
