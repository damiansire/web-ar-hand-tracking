import { DARK, type Fade, type Times } from '../room/vanish';

/** The spiral starts at `from`, nobody is left at `gone`, and at `still` the room is as it was. In milliseconds. */
export const SWALLOW = { from: 200, gone: 1460, still: 2160 } as const;

/** Back is the same from the end, and this many times faster. */
export const BACK_SPEED = 1.2;

/** The person goes away inside of the painting of the spiral, and not all at once. */
export const LEAVING: Fade = { settle: 150, hide: SWALLOW.from, fade: 1, whole: SWALLOW.still };

/** When nothing is turned anymore. */
const COMPLETE = (SWALLOW.still - SWALLOW.from) / BACK_SPEED;
export const COMING_BACK: Times = { settle: 150, blink: COMPLETE, whole: COMPLETE + DARK.after };

/** One moment of the spiral, from 0, when nothing is different. */
export interface Swallow {
  /** How much the room turns around the eye. When it goes back it swings a little to the other side. */
  readonly swirl: number;
  /** How far the person is on their way into the eye. At 1 there is nobody. */
  readonly pull: number;
  /** How large the dark hole is. */
  readonly hole: number;
}

/**
 * How much the spiral covers what is under it. It has the light of now, and whoever comes back may have left in another
 * one: the room takes it as in the other ways, and not at once.
 */
export function coverAt(since: number, leaving: boolean): number {
  return leaving ? 1 : smooth(since / COMING_BACK.settle);
}

export function swallowAt(at: number): Swallow {
  const { from, gone, still } = SWALLOW;
  const pulled = clamp((at - from) / (gone - from));
  const back = clamp((at - gone) / (still - gone));
  return {
    swirl:
      at < gone ? smooth((at - from) / 1100) : (1 - back) ** 2.4 * Math.cos(back * 1.5 * Math.PI),
    // Slowly at first, and at the end there is no way out.
    pull: pulled ** 1.9,
    hole: at < gone ? smooth((at - from - 150) / 700) : 1 - smooth((at - gone) / 220),
  };
}

function smooth(part: number): number {
  const at = clamp(part);
  return at * at * (3 - 2 * at);
}

function clamp(part: number): number {
  return Math.min(1, Math.max(0, part));
}
