/** How a crow is seen from above, flying up. Everything is in halves of its open wings, from the middle of its back. */
type Outline = readonly (readonly [number, number])[];

/** The wings at one moment of a beat. */
interface Beat {
  /** How far the wings reach, seen from above: from half when they are up, to 1 when they are flat. */
  readonly reach: number;
  /** How closed the hand of the wing is: open going down, and tucked back going up. */
  readonly fold: number;
}

/** `phase` goes from 0 to 1 in one beat: down in the first half, and up in the second. */
export function beatAt(phase: number): Beat {
  const turn = (phase - Math.floor(phase)) * 2 * Math.PI;
  const isRising = Math.sin(turn) < 0;
  return {
    reach: 0.76 + 0.24 * Math.cos(2 * turn),
    fold: isRising ? 0.75 * Math.sin(-turn) : 0,
  };
}

const FINGERS = 5;

/** The right wing: a front edge that bends at the wrist, five long feathers open as fingers, and a wavy back edge. */
function wingOf({ reach, fold }: Beat): Outline {
  const wrist = { x: 0.5 * reach, y: -0.27 - 0.06 * fold };
  const points: [number, number][] = [
    [0.05, -0.2],
    [0.24 * reach, -0.27],
    [wrist.x, wrist.y],
  ];
  for (let i = 0; i < FINGERS; i++) {
    const part = i / (FINGERS - 1);
    // From straight out to almost back, and all of them back when the hand closes.
    const angle = -0.12 + 1.05 * part + fold * (0.95 - 0.45 * part);
    const long = 0.53 - 0.13 * part;
    const tip = (away: number, turn: number): [number, number] => [
      wrist.x + Math.cos(angle + turn) * long * away * reach,
      wrist.y + Math.sin(angle + turn) * long * away,
    ];
    points.push(tip(0.93, -0.06), tip(1, 0.03));
    if (i < FINGERS - 1) points.push(tip(0.62, 0.15));
  }
  points.push([0.36 * reach, 0.1], [0.27 * reach, 0.07], [0.2 * reach, 0.13], [0.05, 0.12]);
  return points;
}

/** The right half of the head with its beak, the back and the open tail. */
const BODY: Outline = [
  [0, -0.56],
  [0.022, -0.47],
  [0.066, -0.42],
  [0.076, -0.35],
  [0.068, -0.28],
  [0.105, -0.16],
  [0.112, -0.02],
  [0.075, 0.13],
  [0.06, 0.2],
  [0.155, 0.42],
  [0.11, 0.45],
  [0.06, 0.47],
  [0, 0.48],
];

/** Pictures that are painted once and moved many times, and the box where each one goes: left, top, wide and tall. */
export interface Pictures {
  readonly pictures: readonly ImageBitmap[];
  readonly box: readonly [number, number, number, number];
}

/** How many moments of a beat are painted. More would not be seen. */
const BEATS = 24;

/** Black feathers shine a little blue. */
const COLOUR = { black: '#050507', shine: '#10121b', line: '#1b1f2d' };

/** A whole beat of the wings. The ones that come near are seen larger than this, and soft: they are too near for the camera. */
export function crowPictures(): Promise<Pictures> {
  return paintOnce([-1.12, -0.72, 2.24, 1.44], 420, BEATS, (pencil, i) => {
    const beat = beatAt(i / BEATS);
    for (const side of [1, -1]) {
      pencil.save();
      pencil.scale(side, 1);
      paintWing(pencil, beat);
      pencil.restore();
    }
    pencil.fillStyle = COLOUR.black;
    pencil.fill(softly([...BODY, ...BODY.map(([x, y]) => [-x, y] as const).reverse()]));
  });
}

function paintWing(pencil: OffscreenCanvasRenderingContext2D, beat: Beat): void {
  const outline = wingOf(beat);
  const shine = pencil.createLinearGradient(0, -0.3, 0, 0.15);
  shine.addColorStop(0, COLOUR.black);
  shine.addColorStop(0.35, COLOUR.shine);
  shine.addColorStop(0.75, COLOUR.black);
  pencil.fillStyle = shine;
  pencil.fill(softly(outline));
  // Each long feather has its own edge.
  const [, , wrist = [0, 0]] = outline;
  pencil.strokeStyle = COLOUR.line;
  pencil.lineWidth = 0.007;
  pencil.beginPath();
  for (const [x, y] of outline.slice(3).filter((_, i) => i % 3 === 2 && i < FINGERS * 3 - 1)) {
    pencil.moveTo(wrist[0] + (x - wrist[0]) * 0.35, wrist[1] + (y - wrist[1]) * 0.35);
    pencil.lineTo(x, y);
  }
  pencil.stroke();
}

/** What is torn from the person. Each one covers at least a circle of 1, with points as the ones of feathers. */
export function tearPictures(random: () => number): Promise<Pictures> {
  const POINTS = 22;
  return paintOnce([-1.6, -1.6, 3.2, 3.2], 160, 7, (pencil) => {
    pencil.fillStyle = COLOUR.black;
    pencil.beginPath();
    for (let i = 0; i < POINTS; i++) {
      const angle = ((i + 0.6 * random()) / POINTS) * 2 * Math.PI;
      const far = i % 2 === 0 ? 1.06 : 1.25 + 0.3 * random();
      pencil.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
    }
    pencil.fill();
  });
}

/** One loose feather, with its tip up and a little bent. */
export function featherPicture(): Promise<Pictures> {
  return paintOnce([-0.4, -1.05, 0.8, 2.1], 60, 1, (pencil) => {
    pencil.fillStyle = COLOUR.black;
    pencil.fill(
      softly([
        [0.08, -1],
        [0.24, -0.62],
        [0.25, -0.1],
        [0.17, 0.35],
        [0.04, 0.56],
        [-0.12, 0.4],
        [-0.2, 0],
        [-0.14, -0.55],
      ]),
    );
    pencil.strokeStyle = COLOUR.line;
    pencil.lineWidth = 0.05;
    pencil.beginPath();
    pencil.moveTo(0.08, -0.9);
    pencil.quadraticCurveTo(0.1, 0, -0.04, 1);
    pencil.stroke();
  });
}

async function paintOnce(
  box: Pictures['box'],
  pixels: number,
  count: number,
  draw: (pencil: OffscreenCanvasRenderingContext2D, i: number) => void,
): Promise<Pictures> {
  const [left, top, wide, tall] = box;
  const pictures = Array.from({ length: count }, (_, i) => {
    const canvas = new OffscreenCanvas(pixels, Math.round((pixels * tall) / wide));
    // In memory, to still have it if the graphics stop.
    const pencil = canvas.getContext('2d', { willReadFrequently: true });
    if (!pencil) throw new Error('No canvas');
    pencil.scale(pixels / wide, pixels / wide);
    pencil.translate(-left, -top);
    draw(pencil, i);
    return createImageBitmap(canvas);
  });
  return { pictures: await Promise.all(pictures), box };
}

/** A closed line that goes between the points without corners. */
function softly(points: Outline): Path2D {
  const path = new Path2D();
  const middle = (i: number): readonly [number, number] => {
    const [a = [0, 0], b = [0, 0]] = [points[i % points.length], points[(i + 1) % points.length]];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  path.moveTo(...middle(0));
  for (let i = 1; i <= points.length; i++) {
    const [x, y] = points[i % points.length] ?? [0, 0];
    path.quadraticCurveTo(x, y, ...middle(i));
  }
  path.closePath();
  return path;
}
