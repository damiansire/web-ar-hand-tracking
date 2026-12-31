import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { findBody, shrink } from './body';
import {
  blurPixels,
  DEFAULT_CAMERA_MATCH,
  NEUTRAL_LOOK,
  readCameraLook,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import { crowPictures, featherPicture, tearPictures, type Pictures } from './crow-shape';
import {
  APART,
  BACK_SPEED,
  COMING_BACK,
  crowAt,
  featherAt,
  LEAVING,
  RED,
  redAt,
  restAt,
  takeApart,
  wearAt,
  type Flock,
  type Flying,
  type Piece,
} from './flock';
import type { LoudWay, WayOptions } from './way';

/** The side of the small picture where the person is looked for. */
const COLUMNS = 48;

/** They break up into crows, from the feet to the head. The crows come back, and they are whole again. */
export class Crows implements LoudWay {
  readonly name = 'crows';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  /** What is left of the person. */
  readonly #left = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  #pictures: Record<'crows' | 'tears' | 'feather', Pictures> | undefined;
  #graded: Record<'crows' | 'feather', GradedSprites> | undefined;
  #look: CameraLook = NEUTRAL_LOOK;
  #flock: Flock | undefined;
  /** The piece where each eye is: the light goes away with it. */
  #lights: readonly { readonly x: number; readonly y: number; readonly piece: Piece }[] = [];
  #seen: Seeing | undefined;
  /** The room and the person under the red light. Painted once for each turn: a picture has no time for it. */
  #red: { readonly room: OffscreenCanvas; readonly person: OffscreenCanvas } | undefined;
  #leaving = false;
  #since = -Infinity;

  constructor({
    calm = false,
    random = Math.random,
    cameraMatch = () => DEFAULT_CAMERA_MATCH,
  }: WayOptions = {}) {
    this.#isCalm = calm;
    this.#random = random;
    this.#cameraMatch = cameraMatch;
  }

  get isLoud(): boolean {
    return this.#flock !== undefined;
  }

  get times(): Times {
    if (!this.#flock) return FADING;
    return this.#leaving ? LEAVING : COMING_BACK;
  }

  async open(): Promise<void> {
    const [crows, tears, feather] = await Promise.all([
      crowPictures(),
      tearPictures(this.#random),
      featherPicture(),
    ]);
    this.#pictures = { crows, tears, feather };
  }

  close(): void {
    this.#flock = undefined;
    this.#red = undefined;
    this.#graded = undefined;
  }

  moving(now: number): boolean {
    return now - this.#since < this.times.whole;
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, seen: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    this.#seen = seen;
    this.#flock = undefined;
    this.#red = undefined;
    this.#graded = undefined;
    this.#lights = [];
    // Without a cut there is nobody to break up, and they fade.
    if (this.#isCalm || !this.#pictures || !seen.person) return;
    const body = findBody(shrink(this.#small, seen.person, COLUMNS), COLUMNS);
    if (body.length === 0) return;
    const grid = { wide: seen.person.width / seen.person.height, square: 1 / this.#small.height };
    const flock = takeApart(body, grid, this.#random);
    this.#flock = flock;
    this.#look = readCameraLook(this.#small, seen.room, this.#cameraMatch());
    const blurPx = blurPixels(this.#look, seen.room.height, 0.85);
    this.#graded =
      Math.max(...this.#look.black) > 0.015 || blurPx >= 0.2
        ? {
            crows: gradeSprites(this.#pictures.crows, this.#look.black, blurPx),
            feather: gradeSprites(this.#pictures.feather, this.#look.black, blurPx),
          }
        : undefined;
    this.#red = { room: underRed(seen.room), person: underRed(seen.person) };
    const { left, right } = seen.eyes ?? {};
    this.#lights = [left, right].flatMap((eye) => {
      if (!eye) return [];
      const far = ({ x, y }: Piece) => Math.hypot(x - eye.x, y - eye.y);
      const piece = flock.pieces.reduce((best, one) => (far(one) < far(best) ? one : best));
      return [{ ...eye, piece }];
    });
  }

  paint(pencil: Pencil, size: Size, now: number): void {
    const flock = this.#flock;
    if (!flock) return;
    const since = now - this.#since;
    // Coming back is the same from the end.
    const at = this.#leaving ? since : APART.still - since * BACK_SPEED;
    if (at <= 0 || at >= APART.still) return;
    const { eyes, all } = redAt(at);
    if (this.#red && all > 0) {
      pencil.globalAlpha = all;
      pencil.drawImage(this.#red.room, 0, 0, size.width, size.height);
      pencil.globalAlpha = 1;
    }
    this.#paintLeft(pencil, flock, size, at, all);
    this.#paintEyes(pencil, size, at, eyes);
    this.#paintCrows(pencil, flock, size, at);
  }

  /** What is still there of the person, this red: first it turns black, and then it is missing. */
  #paintLeft(pencil: Pencil, flock: Flock, { width, height }: Size, at: number, red: number): void {
    const { pieces, radius } = flock;
    const person = this.#seen?.person;
    const tears = this.#pictures?.tears;
    // Before that they are whole, and are only painted here once the red room is over them.
    if (!person || !tears || !this.#red || at >= APART.until) return;
    if (at < APART.from && red === 0) return;
    const left = this.#left;
    if (left.width !== width) left.width = width;
    if (left.height !== height) left.height = height;
    const inside = left.getContext('2d');
    if (!inside) return;
    inside.globalCompositeOperation = 'copy';
    inside.drawImage(red < 1 ? person : this.#red.person, 0, 0, width, height);
    if (red > 0 && red < 1) {
      inside.globalCompositeOperation = 'source-atop';
      inside.globalAlpha = red;
      inside.drawImage(this.#red.person, 0, 0, width, height);
      inside.globalAlpha = 1;
    }
    const mark = (i: number, { x, y, crow }: Piece, size: number) => {
      const tear = tears.pictures[i % tears.pictures.length];
      if (!tear) return;
      const one = radius * size * height;
      inside.setTransform(one, 0, 0, one, x * height, y * height);
      inside.rotate(crow.phase * 6);
      inside.drawImage(tear, ...tears.box);
    };
    const worn = pieces.map((piece) => wearAt(piece, at));
    inside.globalCompositeOperation = 'source-atop';
    pieces.forEach((piece, i) => {
      const { dark = 0, hole = 0 } = worn[i] ?? {};
      if (dark === 0 || hole === 1) return;
      inside.globalAlpha = dark;
      mark(i, piece, 0.5 + 0.6 * dark);
    });
    inside.globalAlpha = 1;
    inside.globalCompositeOperation = 'destination-out';
    pieces.forEach((piece, i) => {
      const { hole = 0 } = worn[i] ?? {};
      if (hole > 0) mark(i, piece, hole);
    });
    inside.setTransform(1, 0, 0, 1, 0, 0);
    pencil.globalAlpha = restAt(at);
    pencil.drawImage(left, 0, 0);
    pencil.globalAlpha = 1;
  }

  /** The eyes light up first, and then everything turns red. */
  #paintEyes(pencil: Pencil, { height }: Size, at: number, lit: number): void {
    const [one, other] = this.#lights;
    if (!one || !other) return;
    pencil.save();
    const apart = Math.hypot(one.x - other.x, one.y - other.y) * height;
    for (const { x, y, piece } of [one, other]) {
      paintEye(pencil, x * height, y * height, apart, lit * (1 - wearAt(piece, at).hole));
    }
    pencil.restore();
  }

  #paintCrows(pencil: Pencil, { pieces }: Flock, { height }: Size, at: number): void {
    const flying = pieces.flatMap((piece) => crowAt(piece, at) ?? []);
    // The nearest ones go over the others.
    flying.sort((a, b) => a.size - b.size);
    const featherSource = this.#graded?.feather ?? this.#pictures?.feather;
    const [feather] = featherSource?.pictures ?? [];
    for (const crow of flying) this.#paintCrow(pencil, crow, height);
    if (!feather) return;
    for (const piece of pieces) {
      const fallen = featherAt(piece, at);
      if (!fallen) continue;
      const one = fallen.size * height;
      pencil.save();
      pencil.globalAlpha = fallen.seen;
      pencil.translate(fallen.x * height, fallen.y * height);
      pencil.rotate(fallen.angle);
      pencil.scale(one * fallen.wide, one);
      pencil.drawImage(feather, ...(featherSource?.box ?? [0, 0, 1, 1]));
      pencil.restore();
    }
  }

  #paintCrow(pencil: Pencil, crow: Flying, height: number): void {
    // Backwards in time, the crow would fly with its tail first.
    const forward = this.#leaving ? 1 : -1;
    const { pictures = [], box } = this.#graded?.crows ?? this.#pictures?.crows ?? {};
    const phase = forward * crow.phase;
    const wings = pictures[Math.floor((phase - Math.floor(phase)) * pictures.length)];
    if (!wings || !box) return;
    const one = crow.size * height;
    pencil.save();
    pencil.globalAlpha = crow.seen;
    pencil.translate(crow.x * height, crow.y * height);
    pencil.rotate(crow.angle + (forward * Math.PI) / 2);
    // One half after the other: when it turns, one wing is nearer than the other.
    const lean = crow.lean * forward * 0.5;
    const [left, top, wide, tall] = box;
    const half = wings.width / 2;
    for (const side of [0, 1]) {
      pencil.save();
      pencil.scale(one * (side ? 1 + lean : 1 - lean), one);
      pencil.drawImage(
        wings,
        ...[side * half, 0, half, wings.height],
        ...[side ? 0 : left, top, wide / 2, tall],
      );
      pencil.restore();
    }
    pencil.restore();
  }
}

/** A picture as it is under the red light, and with its own shape. */
function underRed(picture: ImageBitmap): OffscreenCanvas {
  const { width, height } = picture;
  const canvas = new OffscreenCanvas(width, height);
  const pencil = canvas.getContext('2d');
  if (!pencil) throw new Error('No canvas');
  const cover = (how: GlobalCompositeOperation, what: string | CanvasGradient) => {
    pencil.globalCompositeOperation = how;
    pencil.fillStyle = what;
    pencil.fillRect(0, 0, width, height);
  };
  cover('copy', 'black');
  pencil.globalCompositeOperation = 'source-over';
  pencil.drawImage(picture, 0, 0);
  // Without its own colours, or something brown would be a saturated red. And lighter, because this red is dark: what is
  // white already does not get lighter than that.
  cover('saturation', 'grey');
  cover('color-dodge', 'rgb(64 64 64)');
  const far = Math.hypot(width, height) / 2;
  const red = pencil.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, far);
  for (const { at, colour } of RED) red.addColorStop(at, `rgb(${colour.join(' ')})`);
  cover('multiply', red);
  pencil.globalCompositeOperation = 'destination-in';
  pencil.drawImage(picture, 0, 0);
  return canvas;
}

interface GradedSprites {
  readonly box: Pictures['box'];
  readonly pictures: readonly (ImageBitmap | OffscreenCanvas)[];
}

/**
 * Pre-lifts pure black vector sprites onto the room's dark shadow floor and pre-bakes optical blur once per turn
 * so 60fps flight never applies `pencil.filter` across ~150 draw calls per frame.
 */
function gradeSprites(
  source: Pictures,
  black: readonly [number, number, number],
  blurPx: number,
): GradedSprites {
  const needsLift = Math.max(...black) > 0.015;
  const spriteBlur = blurPx >= 0.2 ? Math.min(2.5, blurPx * 1.15) : 0;
  const pad = spriteBlur >= 0.2 ? Math.ceil(spriteBlur * 2.5) : 0;
  const [r, g, b] = black.map((c) => Math.round(Math.min(1, c * 0.9) * 255));
  const pictures = source.pictures.map((sprite) => {
    let base: ImageBitmap | OffscreenCanvas = sprite;
    if (needsLift) {
      const lifted = new OffscreenCanvas(sprite.width, sprite.height);
      const ctx = lifted.getContext('2d');
      if (ctx) {
        ctx.drawImage(sprite, 0, 0);
        // Screen blend lifts black to `rgb(r g b)` while leaving brighter feather highlights intact.
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgb(${String(r)} ${String(g)} ${String(b)})`;
        ctx.fillRect(0, 0, sprite.width, sprite.height);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(sprite, 0, 0);
        base = lifted;
      }
    }
    if (pad <= 0) return base;
    const blurred = new OffscreenCanvas(base.width + pad * 2, base.height + pad * 2);
    const ctx = blurred.getContext('2d');
    if (!ctx) return base;
    const previous = ctx.filter;
    try {
      ctx.filter = `blur(${spriteBlur.toFixed(2)}px)`;
      ctx.drawImage(base, pad, pad);
    } finally {
      ctx.filter = previous;
    }
    return blurred;
  });
  const first = source.pictures[0];
  if (pad > 0 && first && first.width > 0 && first.height > 0) {
    const [left, top, wide, tall] = source.box;
    const sx = wide / first.width;
    const sy = tall / first.height;
    return {
      box: [left - pad * sx, top - pad * sy, wide + 2 * pad * sx, tall + 2 * pad * sy],
      pictures,
    };
  }
  return { box: source.box, pictures };
}

/** A light in the eye, with its dark middle, and what it lights around it. */
function paintEye(pencil: Pencil, x: number, y: number, apart: number, lit: number): void {
  if (lit === 0) return;
  const glow = (reach: number, colours: readonly (readonly [number, string])[]) => {
    const light = pencil.createRadialGradient(x, y, 0, x, y, reach);
    for (const [at, colour] of colours) light.addColorStop(at, colour);
    pencil.fillStyle = light;
    pencil.fillRect(x - reach, y - reach, reach * 2, reach * 2);
  };
  pencil.globalAlpha = lit;
  // What is around gets darker, or a red light would not be seen when everything is red.
  pencil.globalCompositeOperation = 'multiply';
  glow(apart * 0.34, [
    [0, '#8c1a14'],
    [1, '#ffffff'],
  ]);
  pencil.globalCompositeOperation = 'lighter';
  glow(apart * 0.6, [
    [0, 'rgb(255 30 5 / 80%)'],
    [0.22, 'rgb(255 12 0 / 38%)'],
    [1, 'rgb(160 0 0 / 0%)'],
  ]);
  pencil.globalCompositeOperation = 'source-over';
  glow(apart * 0.115, [
    [0, '#120000'],
    [0.26, '#120000'],
    [0.36, '#ff6a40'],
    [0.55, '#ff2a10'],
    [0.82, '#e01000'],
    [1, 'rgb(190 0 0 / 0%)'],
  ]);
}
