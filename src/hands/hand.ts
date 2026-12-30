/** A point of a hand. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A point of a hand as a body, with how far it is too. */
export interface Deep extends Point {
  readonly z: number;
}

/** What the model says of one hand. Its 21 points are the wrist and then four for each finger, thumb first. */
export interface Points {
  /** Where they are in the picture, in pixels. */
  readonly seen: readonly Point[];
  /** Where they are in space. Only how far they are from each other counts, so it can be turned. */
  readonly body: readonly Deep[];
  /** From 0 to 1, how much it looks like a right hand. The picture must not be mirrored. */
  readonly right: number;
}

export interface Hand {
  /** Neither of the two is most hands: half closed, pointing or holding something. */
  readonly shape: 'open' | 'closed' | 'neither';
  /** Which hand of the person it is. Without it, the model is not sure. */
  readonly side: 'right' | 'left' | undefined;
  /** The middle of the palm and how long it is, in parts of the picture: 0.5 is the middle. */
  readonly palm: { readonly x: number; readonly y: number; readonly size: number };
}

/** Changing a number here means measuring again: see docs/choices.md. */
export const RULE = {
  /** The tip of every finger is this much further from the wrist than its middle joint: it is stretched. */
  open: 1.1,
  /** With less than this in every finger, all of them are bent. */
  closed: 0.9,
  /** How sure the model has to be of which hand it is. */
  sure: 0.8,
} as const;

const POINTS = 21;
const WRIST = 0;
/** Where the fingers begin, without the thumb: it is also out in some fists. */
const KNUCKLES = [5, 9, 13, 17] as const;
/** From the knuckle of a finger, to its middle joint and to its tip. */
const JOINT = 1;
const TIP = 3;
/** The middle of the palm is a bit nearer to the knuckles than to the wrist. */
const MIDDLE = 0.6;
/** A palm is longer than wide, by this much. */
const LONG = 1.3;

/** Reads a hand in a picture of this size. */
export function readHand(points: Points, width: number, height: number): Hand {
  const { seen, body, right } = points;
  // With less the hand would be another one, and with more they are of two.
  for (const { length } of [seen, body]) {
    if (length !== POINTS)
      throw new Error(`The hand has ${String(length)} points, not ${String(POINTS)}`);
  }
  return { shape: shapeOf(body), side: sideOf(right), palm: palmOf(seen, width, height) };
}

/**
 * It looks at the body and not at the picture: a finger that points at the camera is short in the picture, and
 * a bent one can look straight.
 */
function shapeOf(body: readonly Deep[]): Hand['shape'] {
  const wrist = at(body, WRIST);
  const reach = KNUCKLES.map(
    (knuckle) => far(at(body, knuckle + TIP), wrist) / far(at(body, knuckle + JOINT), wrist),
  );
  if (reach.every((much) => much > RULE.open)) return 'open';
  if (reach.every((much) => much < RULE.closed)) return 'closed';
  return 'neither';
}

function sideOf(right: number): Hand['side'] {
  if (right >= RULE.sure) return 'right';
  if (1 - right >= RULE.sure) return 'left';
  return undefined;
}

function palmOf(seen: readonly Point[], width: number, height: number): Hand['palm'] {
  const wrist = at(seen, WRIST);
  const knuckles = KNUCKLES.map((knuckle) => at(seen, knuckle));
  const middle = (axis: 'x' | 'y') => {
    const top = knuckles.reduce((sum, knuckle) => sum + knuckle[axis], 0) / knuckles.length;
    return wrist[axis] + (top - wrist[axis]) * MIDDLE;
  };
  // A palm that leans to the camera looks short, and one that is seen from its side looks narrow.
  const long = Math.hypot(at(seen, 9).x - wrist.x, at(seen, 9).y - wrist.y);
  const wide = Math.hypot(at(seen, 17).x - at(seen, 5).x, at(seen, 17).y - at(seen, 5).y);
  // In parts of the width, because a circle around the palm has only one size.
  return {
    x: middle('x') / width,
    y: middle('y') / height,
    size: Math.max(long, wide * LONG) / width,
  };
}

function far(a: Deep, b: Deep): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function at<P>(points: readonly P[], index: number): P {
  const point = points[index];
  if (!point) throw new Error(`The hand has no point ${String(index)}`);
  return point;
}
