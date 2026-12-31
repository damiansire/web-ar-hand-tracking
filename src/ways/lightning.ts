import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { boxOf, findBody, shrink, type Body } from './body';
import {
  arcLine,
  arcsConverge,
  arcsLeft,
  arcsOver,
  edgeOf,
  targetOf,
  type Arc,
  type Edge,
} from './arcs';
import {
  boltAt,
  dice,
  JUMP,
  knotsOf,
  MOST,
  sparkLine,
  sparksFrom,
  traceOf,
  type Bolt,
  type Line,
  type Spark,
} from './bolt';
import {
  blurPixels,
  DEFAULT_CAMERA_MATCH,
  NEUTRAL_LOOK,
  readCameraLook,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import { Paint, type Values } from './gl';
import program from './lightning.frag?raw';
import { headOf } from './spiral';
import {
  clamp,
  COMING_BACK,
  comingBackAt,
  LANDING,
  LEAVING,
  leavingAt,
  smooth,
  STRIKE,
  thunderAt,
} from './strike';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** The sides of the small pictures where the person and their edge are looked for. */
const COLUMNS = 48;
const EDGE_COLUMNS = 96;

/** Where the program wants to know how far aside the bolt is: this many heights, from the first to the last. */
const TRAIL = { count: 24, top: -0.15, bottom: 1.1 };

/** Four numbers for each knot, on their way to the program. */
const KNOTS = new Float32Array(MOST * 4);

/** The smallest that somebody can be. A piece of a hand has no size in a small picture, and the program divides by it. */
const LEAST = 0.05;

/** The person in small pictures, and a number to have always the same bolt. */
interface Seen {
  readonly body: Uint8ClampedArray;
  readonly edge: Uint8ClampedArray;
  readonly seed: number;
}

/** How much further than somebody the light goes: its front is not even in the program, and they have loose hairs. */
const PAST = 0.16;

/** All that is known of who is struck. */
export interface Struck {
  /** How wide the picture is. */
  readonly wide: number;
  readonly bolt: Bolt;
  /** How large they are: 1 is as high as the picture. */
  readonly size: number;
  readonly top: number;
  readonly bottom: number;
  /** How far to the sides the light has to go from the bolt to fill them, and not more, or it would do it sooner. */
  readonly across: number;
  readonly arcs: readonly Arc[];
  readonly sparks: readonly Spark[];
}

/** A bolt lands on them, they are only light, and it takes that light with it. Another one brings them back. */
export class Lightning implements LoudWay {
  readonly name = 'lightning';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  readonly #lines: WebGLBuffer;
  #pictures: readonly WebGLTexture[] = [];
  #seen: Seen | undefined;
  #struck: Struck | undefined;
  #look: CameraLook = NEUTRAL_LOOK;
  #leaving = false;
  #since = -Infinity;

  /** Fails when the computer has no graphics for it, and then somebody has to leave in another way. */
  constructor({
    calm = false,
    random = Math.random,
    cameraMatch = () => DEFAULT_CAMERA_MATCH,
  }: WayOptions = {}) {
    this.#isCalm = calm;
    this.#random = random;
    this.#cameraMatch = cameraMatch;
    // Without a graphics card it would take longer to paint than to happen.
    const gl = this.#canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('No graphics for the lightning');
    this.#gl = gl;
    this.#paint = new Paint(gl, program);
    // The first place is the one of the only block of the program, unless it is told another one.
    this.#lines = gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.#lines);
    gl.bufferData(gl.UNIFORM_BUFFER, KNOTS.byteLength, gl.DYNAMIC_DRAW);
  }

  get isLoud(): boolean {
    return this.#seen !== undefined;
  }

  get times(): Times {
    if (!this.#seen) return FADING;
    return this.#leaving ? LEAVING : COMING_BACK;
  }

  async open(signal: AbortSignal): Promise<void> {
    while (!this.#paint.isReady()) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.throwIfAborted();
    }
    const { LINEAR, LINEAR_MIPMAP_LINEAR } = this.#gl;
    // Smaller copies of the person: in a line of light all of them fits in some pixels.
    this.#pictures = [LINEAR, LINEAR_MIPMAP_LINEAR, LINEAR].map((small) =>
      this.#makePicture(small),
    );
  }

  moving(now: number): boolean {
    return now - this.#since < this.#still;
  }

  shake(now: number): number {
    if (!this.#seen) return 0;
    return thunderAt(now - this.#since - (this.#leaving ? STRIKE.lands : LANDING.lands));
  }

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // Without a cut there is nobody to strike, and they fade. As when the graphics stop, which can be at any moment.
    this.#seen = this.#struck = undefined;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const body = shrink(this.#small, person, COLUMNS);
    if (findBody(body, COLUMNS).length === 0) return;
    const edge = shrink(this.#small, person, EDGE_COLUMNS);
    this.#fill(room, person);
    this.#look = readCameraLook(this.#small, room, this.#cameraMatch());
    this.#seen = { body, edge, seed: this.#random() * 1e6 };
  }

  paint(pencil: Pencil, { width, height }: Size, now: number): void {
    const at = now - this.#since;
    if (!this.#seen || at <= 0 || at >= this.#still || this.#gl.isContextLost()) return;
    const struck = this.#strike(this.#seen, width / height);
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const canvas = this.#canvas;
    const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    const { knots, ...values } = valuesOf(struck, at, this.#leaving);
    const gl = this.#gl;
    KNOTS.set(knots);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.#lines);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, KNOTS);
    this.#paint.paint(wide, high, {
      ...values,
      few: {
        ...values.few,
        camBlack: this.#look.black,
        camWhite: this.#look.white,
        camGrain: this.#look.grain,
        camSoft: blurPixels(this.#look, height),
      },
    });
    pencil.drawImage(canvas, 0, 0, width, height);
  }

  close(): void {
    this.#seen = undefined;
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** When nothing of it is left. */
  get #still(): number {
    if (!this.#seen) return FADING.whole;
    return this.#leaving ? STRIKE.still : LANDING.still;
  }

  /** Only here it is known how wide the picture is. The cut has almost the same shape, and that would be seen. */
  #strike(seen: Seen, wide: number): Struck {
    if (this.#struck?.wide === wide) return this.#struck;
    const edge = edgeOf(seen.edge, EDGE_COLUMNS, wide);
    this.#fillEdge(edge);
    const body = bodyIn(seen.body, COLUMNS, wide);
    return (this.#struck = strikeOn(body, edge, this.#leaving, dice(seen.seed)));
  }

  #makePicture(small: number): WebGLTexture {
    const gl = this.#gl;
    const picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    return picture;
  }

  #fill(room: ImageBitmap, person: ImageBitmap): void {
    const gl = this.#gl;
    [room, person].forEach((picture, i) => {
      this.#use(i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    });
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #fillEdge({ columns, rows, far }: Edge): void {
    const gl = this.#gl;
    this.#use(2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, columns, rows, 0, gl.RED, gl.FLOAT, far);
  }

  #use(i: number): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, this.#pictures[i] ?? null);
  }
}

/** The person in a picture this wide, whatever the shape of the small one where they are looked for. */
export function bodyIn(rgba: Uint8ClampedArray, columns: number, wide: number): Body {
  const rows = rgba.length / 4 / columns;
  return findBody(rgba, columns).map(({ x, y }) => ({ x: (x * wide * rows) / columns, y }));
}

/** Where the bolt goes, and all that jumps around it. */
export function strikeOn(body: Body, edge: Edge, leaving: boolean, random: () => number): Struck {
  const { wide } = edge;
  const box = boxOf(body);
  const square = 1 / edge.rows;
  // Whoever is cut by the edge of the picture goes on under it.
  const bottom = box.bottom > 1 - 3 * square ? 1.03 : box.bottom + square;
  const floor = Math.min(0.985, bottom);
  const lowest = body.filter(({ y }) => y > box.bottom - 0.12);
  const foot = { x: lowest.reduce((sum, { x }) => sum + x, 0) / lowest.length, y: floor };
  // It goes over the head, and through all of them down to the floor.
  const head = { x: headOf(body).x + 0.04 * (random() - 0.5), y: Math.max(0.1, box.top) };
  const bolt = {
    way: [
      { x: head.x + (random() < 0.5 ? -1 : 1) * (0.06 + 0.14 * random()), y: TRAIL.top },
      head,
      foot,
    ],
    // In a narrow picture its branches are shorter, or they would cross all of it.
    size: Math.min(1, wide),
    seed: Math.floor(random() * 1e6),
  };
  const half = (box.right - box.left) / 2;
  const size = Math.min(1, Math.max(LEAST, 2 * half, box.bottom - box.top));
  const target = targetOf(body, edge, size);
  const { arcs, lands, still } = leaving ? STRIKE : LANDING;
  const over = { from: arcs, until: lands, count: leaving ? 22 : 10 };
  const converge = { from: arcs, until: lands, count: leaving ? 16 : 10 };
  const last = leaving
    ? { from: STRIKE.gone - 40, until: still - 260, count: 9 }
    : { from: LANDING.cools - 40, until: still - 260, count: 6 };
  return {
    wide,
    bolt,
    size,
    top: box.top - square,
    bottom,
    across: acrossOf(body, bolt, leaving) + PAST,
    arcs: [
      ...arcsOver(target, over, random),
      ...arcsConverge(foot, { wide, half, size }, converge, random),
      ...(leaving ? arcsLeft(foot, { half, size }, last, random) : arcsOver(target, last, random)),
    ],
    sparks: [
      ...sparksFrom(
        head,
        { count: 18, born: lands + 40, until: still, floor, push: 1.4 * size },
        random,
      ),
      ...sparksFrom(
        foot,
        { count: 22, born: lands + 90, until: still, floor, push: 2.1 * size },
        random,
      ),
    ],
  };
}

/** How far somebody gets from the bolt, wherever it jumps while they are light. */
function acrossOf(body: Body, bolt: Bolt, leaving: boolean): number {
  const [from, until] = leaving ? [STRIKE.lands, STRIKE.gone] : [LANDING.lands, LANDING.still];
  let most = 0;
  for (let at = from; at < until + JUMP; at += JUMP) {
    const trail = trailOf(boltAt(bolt, { reach: 1, bright: 1, at }).main);
    for (const { x, y } of body) most = Math.max(most, Math.abs(x - asideAt(trail, y)));
  }
  return most;
}

/** What the program has to know to paint this moment. */
export function valuesOf(
  struck: Struck,
  at: number,
  leaving: boolean,
): Values & { readonly knots: readonly number[] } {
  const { reach, bolt, full, risen, trace, ...rest } = leaving ? leavingAt(at) : comingBackAt(at);
  // The top goes first, and what is lowest goes after it. Both start slowly, as something heavy does, and are faster at
  // the end: with these powers the shape gets long in the first pictures, and leaves the picture as a line.
  const go = (from: number, to: number, part: number) => from + (to - from) * clamp(part);
  const top = go(struck.top, -0.4, (risen * 1.5) ** 1.7);
  const bottom = go(struck.bottom, -0.2, clamp((risen - 0.15) / 0.85) ** 1.8);
  // What is left of the bolt when it is gone does not jump anymore.
  const still = { at: leaving ? Math.min(at, STRIKE.gone) : at, reach };
  const { main, branches } = boltAt(struck.bolt, { ...still, bright: bolt });
  const left = traceOf(main, trace, struck.bolt.seed);
  // The branches go out while the light starts to go up.
  const fades = 1 - smooth(risen / 0.3);
  const knots = knotsOf(
    [
      main.map((knot, i) => (knot.y < bottom ? knot : (left[i] ?? knot))),
      ...branches.map((line) =>
        line.map(({ x, y, bright, thick }) => ({
          ...{ x, y },
          bright: bright * fades,
          thick: thick * fades,
        })),
      ),
      ...struck.arcs.map((arc) => arcLine(arc, at)),
    ],
    struck.sparks.map((spark) => sparkLine(spark, at)),
  );
  const isHidden = at >= LANDING.cools - COMING_BACK.settle;
  return {
    whole: { room: 0, person: 1, edge: 2, count: knots.length / 4 },
    few: {
      ...rest,
      wide: struck.wide,
      large: struck.size,
      seconds: at / 1000,
      filled: full * struck.across,
      body: [struck.top, struck.bottom],
      drawn: [top, bottom],
      heights: [TRAIL.top, TRAIL.bottom],
      bend: leaving ? 1.5 : 0.4,
      // While they leave it is them, until they are only light. Coming back it is nobody, and once the camera is under the
      // light, somebody who is not where the cut says: then the program cannot count on their colours.
      there: leaving ? (at < LEAVING.hide ? 1 : 0) : isHidden ? -1 : 0,
      jump: Math.floor(at / JUMP),
    },
    ones: { trail: trailOf(boltAt(struck.bolt, { ...still, reach: 1, bright: 1 }).main) },
    knots,
  };
}

/** How far aside a line is at each height. */
function trailOf(line: Line): number[] {
  const { count, top, bottom } = TRAIL;
  return Array.from({ length: count }, (_, i) => {
    const y = top + ((bottom - top) * i) / (count - 1);
    const next = line.findIndex((point) => point.y > y);
    const [one, other] = [line[next - 1], line[next]];
    if (!one || !other) return (next === 0 ? line[0] : line.at(-1))?.x ?? 0;
    return one.x + ((other.x - one.x) * (y - one.y)) / (other.y - one.y);
  });
}

/** How far aside the bolt is at this height, as the program works it out. */
export function asideAt(trail: readonly number[], y: number): number {
  const { count, top, bottom } = TRAIL;
  const at = clamp((y - top) / (bottom - top)) * (count - 1);
  const i = Math.min(Math.floor(at), count - 2);
  const [one = 0, other = 0] = [trail[i], trail[i + 1]];
  return one + (other - one) * (at - i);
}
