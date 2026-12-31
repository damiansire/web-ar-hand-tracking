import type { Fade } from '../room/vanish';

/**
 * Leaving, in milliseconds: arcs run over the person, a bolt looks for its way down and lands, they are only light, that
 * light goes up along the bolt, and the room is as it was.
 */
export const STRIKE = {
  arcs: 30,
  leader: 730,
  lands: 850,
  light: 1120,
  rises: 1150,
  gone: 1425,
  still: 2200,
} as const;

/** Coming back: arcs in the empty place, the bolt lands, its line opens into a shape of light, and it cools down. */
export const LANDING = {
  arcs: 30,
  leader: 290,
  lands: 400,
  open: 690,
  cools: 800,
  still: 1500,
} as const;

/** The person hands off directly to the shader at impact so they shatter into filaments and sparks instead of a solid fill. */
export const LEAVING: Fade = {
  settle: 150,
  hide: STRIKE.lands,
  fade: 1,
  whole: STRIKE.still,
};

/**
 * The camera takes the place of the empty room under the shape of light, before it cools down. So the person is seen as
 * they are now, and nothing has to get dark to hide the change.
 */
const CHANGE = 90;
export const COMING_BACK: Fade = {
  settle: CHANGE,
  hide: CHANGE,
  fade: 1,
  whole: LANDING.cools,
  ends: LANDING.still,
};

/** How long the light of the bolt takes to be at its brightest. Faster, it can make some people ill. */
export const RISE = 210;

/** How long the bolt is seen on them before the light starts to fill them. */
const FIRST = 40;

/**
 * How much of its light a dark room loses. A bright one loses less in lightning.frag: with more, getting dark and
 * getting light again would be another flash.
 */
const DARK = 0.17;

/** One moment of it. All of them are 0 when nothing is different. */
export interface Moment {
  /** How much darker the room is. */
  readonly dark: number;
  /** How much the edge of the person shines, before the bolt. */
  readonly charge: number;
  /** The light of the bolt in the room. */
  readonly flash: number;
  /** How far down the bolt is, and how bright. */
  readonly reach: number;
  readonly bolt: number;
  /** How far the light went from the bolt to the sides: at 1 the person is only light. */
  readonly full: number;
  /** How much larger than the person that light is, in heights of the picture. */
  readonly swell: number;
  /** How bright that light is, and what it lights around it. */
  readonly heat: number;
  readonly lit: number;
  /** How far the shape of light has gone up, and how much of its width is left. */
  readonly risen: number;
  readonly thin: number;
  /** What is left in the air where the bolt was, from 1, and on the floor. */
  readonly trace: number;
  readonly ember: number;
}

/** How bright the shape of light is at most, and until when nothing is seen through it in lightning.frag. */
const BRIGHTEST = 9;
export const SOLID = 6.5;

/** The thinnest that it gets. */
const LINE = 0.012;

export function leavingAt(at: number): Moment {
  const { arcs, leader, lands, light, rises, gone, still } = STRIKE;
  const risen = clamp((at - rises) / (gone - rises));
  // Slower at first: near the bolt there is more of them to fill, at both sides and from the head to the feet.
  const full = clamp((at - lands - FIRST) / (light - lands - FIRST)) ** 1.25;
  // When it is gone its glow is still seen at the top of the picture, for a moment.
  const heat = at < lands ? 0 : BRIGHTEST * (1 - smooth((at - gone) / 120));
  return {
    // Half of it comes back in the light of the bolt, or after it the room would get light once more.
    dark:
      DARK *
      smooth((at - arcs) / 600) *
      (1 - 0.5 * smooth((at - lands) / 250)) *
      (1 - smooth((at - gone) / (still - gone))),
    charge: clamp((at - arcs) / (lands - arcs)) ** 1.6 * (1 - smooth((at - light) / 80)),
    flash: flashAt(at - lands, still - lands),
    reach: clamp((at - leader) / (lands - leader)),
    bolt: strengthAt(at - leader, lands - leader, gone - leader),
    full,
    swell: 0.004 + 0.01 * smooth((at - lands) / (light - lands)),
    heat,
    lit: smooth(full) * glowOf(heat),
    risen,
    thin: LINE + (1 - LINE) * (1 - smooth(risen * 1.15)) ** 1.5,
    trace: at < rises ? 0 : 1 - smooth((at - gone + 60) / 330),
    ember: smooth((at - lands) / 200) * (1 - clamp((at - lands) / (still - 60 - lands))) ** 1.6,
  };
}

export function comingBackAt(at: number): Moment {
  const { arcs, leader, lands, open, cools, still } = LANDING;
  const opened = clamp((at - lands) / (open - lands));
  const cold = clamp((at - cools) / (still - 220 - cools));
  // It loses its light quickly at first, as all that is hot.
  const heat = BRIGHTEST * smooth((at - lands) / 80) * (1 - cold) ** 2.8;
  return {
    dark: 0.8 * DARK * smooth((at - arcs) / 300) * (1 - smooth((at - lands) / (cools - lands))),
    charge: 0.55 * clamp((at - arcs) / (lands - arcs)) * (1 - opened),
    flash: flashAt(at - lands, still - lands),
    reach: clamp((at - leader) / (lands - leader)),
    bolt: strengthAt(at - leader, lands - leader, open + 60 - leader),
    full: at < lands ? 0 : 1,
    swell: 0.006 + 0.022 * smooth(opened),
    heat,
    lit: smooth(opened) * glowOf(heat),
    risen: 0,
    // Evenly: it fills most of the picture when they are near, and faster in the middle it would be a sudden flash.
    thin: LINE + ((1 - LINE) * (opened + smooth(opened))) / 2,
    trace: 0,
    ember: 0,
  };
}

/** What is hot lights what is around it, and a little hotter it is not seen to light more. */
function glowOf(heat: number): number {
  return Math.min(1, heat / 4);
}

/** Up slowly enough for everybody, and down much more slowly. */
function flashAt(since: number, long: number): number {
  return smooth(since / RISE) * (1 - clamp((since - RISE) / (long - RISE))) ** 2.6;
}

/** Weak while it looks for its way, and then with all its strength until nothing goes through it. */
function strengthAt(since: number, lands: number, ends: number): number {
  if (since <= 0) return 0;
  if (since < lands) return 0.4;
  return (0.4 + 0.6 * smooth((since - lands) / 80)) * (1 - smooth((since - ends) / 160));
}

/** Thunder moves the camera a little. In heights of the picture, this long after the bolt landed. */
export function thunderAt(since: number): number {
  const after = since / 1000;
  if (after < 0 || after > 0.4) return 0;
  return 0.0085 * Math.exp(-10 * after) * Math.sin(after * 2 * Math.PI * 12);
}

export function smooth(part: number): number {
  const at = clamp(part);
  return at * at * (3 - 2 * at);
}

export function clamp(part: number): number {
  return Math.min(1, Math.max(0, part));
}
