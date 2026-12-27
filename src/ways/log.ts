import { boxOf, type Body, type Point } from './body';

/** Where the log ends up. Distances are in heights of the picture. */
export interface Log {
  readonly foot: Point;
  readonly tall: number;
  readonly radius: number;
  /** From how high it falls: from inside of the cloud, which is a little higher than the person. */
  readonly drop: number;
}

/** What changes while it falls. The angle is in radians. */
export interface Pose {
  readonly lift: number;
  readonly angle: number;
  readonly wide: number;
  readonly high: number;
}

/** In milliseconds since the seal: it falls inside the smoke, and lands when it can be seen. */
export const FALL = { from: 600, land: 960, still: 2300 } as const;

/** Standing on the floor. */
export const REST: Pose = { lift: 0, angle: 0, wide: 1, high: 1 };

/** A log where somebody was, almost as tall as what was seen of them. */
export function placeLog(body: Body): Log {
  const box = boxOf(body);
  const tall = Math.min(0.76, Math.max(0.26, (box.bottom - box.top) * 0.74));
  // Whoever is cut by the edge of the picture goes on below it, and so does the log.
  const foot = box.bottom > 0.95 ? 1.05 : box.bottom;
  const x = body.reduce((sum, spot) => sum + spot.x, 0) / body.length;
  const drop = Math.min(0.8 * tall, Math.max(0.1, foot - tall - box.top + 0.15));
  return { foot: { x, y: foot }, tall, radius: tall * 0.185, drop };
}

/** Nothing before it starts to fall. It lands, jumps a little, and rocks on its foot until it is still. */
export function poseAt({ tall, radius, drop }: Log, since: number): Pose | undefined {
  if (since < FALL.from) return undefined;
  if (since < FALL.land) {
    const part = (since - FALL.from) / (FALL.land - FALL.from);
    return { ...REST, lift: drop * (1 - part * part), angle: 0.2 - 0.11 * part };
  }
  if (since >= FALL.still) return REST;
  const after = (since - FALL.land) / 1000;
  const angle = 0.09 * Math.exp(-3 * after) * Math.cos(after * 2 * Math.PI * 2.1);
  const jump = after < 0.17 ? 0.035 * tall * Math.sin((after / 0.17) * Math.PI) : 0;
  const squash = Math.max(0, 1 - after / 0.13);
  return {
    // It turns over the edge of its foot, not over the middle: that is what lifts it.
    lift: jump + radius * Math.abs(Math.sin(angle)),
    angle,
    wide: 1 + 0.05 * squash,
    high: 1 - 0.07 * squash,
  };
}
