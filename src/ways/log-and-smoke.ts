import type { Size } from '../room/size';
import { FADING, mixAt, type Pencil, type Times, type Way } from '../room/vanish';
import barkProgram from './bark.frag?raw';
import { findBody, type Body, type Point } from './body';
import { Paint } from './gl';
import { lightOf, type Light } from './light';
import logProgram from './log.frag?raw';
import { FALL, placeLog, poseAt, REST, type Log } from './log';
import smokeProgram from './smoke.frag?raw';
import { burst, COVERED, dust, floated, MOST, puffAt, type Puff } from './smoke';

/** With more pixels it takes longer, and is sharper than what the camera gives around it. */
const PIXELS = 960 * 540;

/** The side of the small pictures where the person and the light are looked for. */
const COLUMNS = 48;

/** The bark is painted once, this large and with this many radii of the log from bottom to top. */
const BARK = { side: 1024, tall: 7.5 };

/** What is seen of the log in its picture: the left, bottom, right and top, in radii from its foot. */
const VIEW = { left: -1.5, bottom: -0.5, right: 2, over: 0.5 };

/** Of the height of the log, in pixels. It is seen at about half of this, which makes its edges soft. */
const LOG_PIXELS = 900;

/** They leave in a cloud of smoke, and a log falls where they were. In another cloud, they are back. */
export class LogAndSmoke implements Way {
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #programs: { readonly bark: Paint; readonly log: Paint; readonly smoke: Paint };
  /** What the log looks like, from the moment when it is first seen. */
  #logPicture: OffscreenCanvas | undefined;
  readonly #small = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  #puffs: Puff[] = [];
  #log: Log | undefined;
  #light: Light = { colour: [1, 1, 1], side: 0 };
  #middle: Point = { x: 0, y: 0 };
  #leaving = false;
  #since = -Infinity;
  #isLoud = false;

  /** Fails when the computer has no graphics for it, and then somebody has to leave in another way. */
  constructor({ calm = false, random = Math.random } = {}) {
    this.#isCalm = calm;
    this.#random = random;
    // Without a graphics card it would take longer to paint than to happen.
    const gl = this.#canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('No graphics for the smoke');
    this.#gl = gl;
    this.#programs = {
      bark: new Paint(gl, barkProgram),
      log: new Paint(gl, logProgram),
      smoke: new Paint(gl, smokeProgram),
    };
  }

  /** Whether the last one who turned did it with smoke, a log that falls and sound. If not, they fade. */
  get isLoud(): boolean {
    return this.#isLoud;
  }

  get times(): Times {
    return this.#isLoud ? COVERED : FADING;
  }

  /** Waits until all can be painted, without stopping the page. Fails when `signal` says that it is enough. */
  async open(signal: AbortSignal): Promise<void> {
    while (!Object.values(this.#programs).every((program) => program.isReady())) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.throwIfAborted();
    }
    this.#paintBark();
  }

  moving(now: number): boolean {
    // By then all the smoke is gone too, also when they come back.
    return now - this.#since < (this.#isLoud ? FALL.still : FADING.whole);
  }

  /** The blow of the log moves the camera, which is on the same table. */
  shake(now: number): number {
    const after = (now - this.#since - FALL.land) / 1000;
    if (!this.#isLoud || !this.#leaving || after < 0 || after > 0.35) return 0;
    return 0.007 * Math.exp(-11 * after) * Math.sin(after * 2 * Math.PI * 14);
  }

  turn(leaving: boolean, { room, person }: Parameters<Way['turn']>[1], now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // The graphics can stop at any moment. Then they fade, and only a log that was already there is seen.
    const isLost = this.#gl.isContextLost();
    this.#isLoud = !this.#isCalm && !isLost;
    if (isLost && leaving) this.#log = undefined;
    if (isLost) return;
    const wide = room.width / room.height;
    let body = person ? findBody(this.#shrink(person), COLUMNS) : [];
    // Without a cut the whole picture changes, and all of it has to be covered.
    if (body.length === 0) body = grid(0, wide, 0, 1);
    if (leaving) {
      this.#log = placeLog(body);
      this.#logPicture = undefined;
      this.#light = lightOf(this.#shrink(room), COLUMNS, this.#log.foot.x / wide);
    } else if (this.#log) {
      // Whoever comes back may not be where they were, and the log has to be covered too.
      const { foot, tall, radius } = this.#log;
      const [left, right] = [foot.x - radius, foot.x + radius * VIEW.right];
      body = [...body, ...grid(left, right, foot.y - tall, Math.min(1, foot.y))];
    }
    if (!this.#isLoud) return;
    const xs = body.map(({ x }) => x);
    this.#middle = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: body.reduce((sum, { y }) => sum + y, 0) / body.length,
    };
    this.#puffs = [...this.#puffs, ...burst(body, now, this.#random)];
    if (!leaving || !this.#log) return;
    const { foot, radius } = this.#log;
    this.#puffs.push(...dust(foot, radius * 2, now + FALL.land, this.#random));
  }

  paint(pencil: Pencil, size: Size, now: number): void {
    this.#drawLog(pencil, size, now);
    this.#drawSmoke(pencil, size, now);
  }

  close(): void {
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #paintBark(): void {
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, BARK.side, BARK.side);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const texture = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture;
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    this.#programs.bark.paint(BARK.side, BARK.side, { few: { tall: BARK.tall } });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Only once each time: after this it only moves, and a picture of it is enough. */
  #paintLog({ tall, radius }: Log): OffscreenCanvas {
    const { left, bottom, right, over } = VIEW;
    const top = tall / radius + over;
    const height = LOG_PIXELS;
    const width = Math.round((height * (right - left)) / (top - bottom));
    this.#resize(width, height);
    this.#programs.log.paint(width, height, {
      whole: { bark: 0 },
      few: {
        view: [left, bottom, right, top],
        tall: tall / radius,
        barkTall: BARK.tall,
        light: this.#light.colour,
        side: this.#light.side,
      },
    });
    const picture = new OffscreenCanvas(width, height);
    // In memory, to still have it if the graphics stop.
    picture.getContext('2d', { willReadFrequently: true })?.drawImage(this.#canvas, 0, 0);
    return picture;
  }

  #drawLog(pencil: Pencil, { height }: Size, now: number): void {
    const since = now - this.#since;
    if (!this.#log) return;
    const { foot, radius, tall } = this.#log;
    // When somebody comes back it is there until they are.
    const isStill = !this.#isLoud || !this.#leaving;
    const pose = isStill ? REST : poseAt(this.#log, since);
    const seen = isStill ? 1 - mixAt(since, this.#leaving, this.times).person : 1;
    if (!pose || seen === 0) return;
    if (!this.#logPicture && this.#gl.isContextLost()) return;
    // Not before: on a slow computer it takes a while, and here the smoke covers it.
    const picture = (this.#logPicture ??= this.#paintLog(this.#log));
    pencil.save();
    pencil.globalAlpha = seen;
    pencil.translate(foot.x * height, foot.y * height);

    // The higher it is, the wider and lighter its shadow.
    const high = Math.min(1, pose.lift / tall);
    pencil.save();
    pencil.scale(radius * height * 1.9 * (1 + high), radius * height * 0.5 * (1 + high));
    const shadow = pencil.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0.3, `rgb(0 0 0 / ${String(0.5 * (1 - high))})`);
    shadow.addColorStop(1, 'rgb(0 0 0 / 0)');
    pencil.fillStyle = shadow;
    pencil.fillRect(-1, -1, 2, 2);
    pencil.restore();

    const one = radius * height;
    pencil.translate(0, -pose.lift * height);
    pencil.rotate(pose.angle);
    pencil.scale(pose.wide * one, pose.high * one);
    const { left, bottom, right, over } = VIEW;
    const top = tall / radius + over;
    pencil.imageSmoothingQuality = 'high';
    pencil.drawImage(picture, left, -top, right - left, top - bottom);
    pencil.restore();
  }

  #drawSmoke(pencil: Pencil, { width, height }: Size, now: number): void {
    this.#puffs = this.#puffs.filter(({ born, life }) => now < born + life);
    const seen = this.#puffs.flatMap((puff) => {
      const at = puffAt(puff, now);
      return at ? [{ ...at, depth: puff.depth }] : [];
    });
    // The oldest ones go first when there are too many: they are almost gone.
    const puffs = seen.slice(-MOST);
    if (puffs.length === 0) return;
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const size = [Math.round(width * scale), Math.round(height * scale)] as const;
    this.#resize(...size);
    // As it floats, the whole cloud grows and goes up, and what is painted on it goes with it.
    const grown = floated(now - this.#since);
    this.#programs.smoke.paint(...size, {
      whole: { count: puffs.length },
      few: {
        cloud: [this.#middle.x, this.#middle.y - 0.1 * grown, 1 + 0.35 * grown],
        light: this.#light.colour,
        side: this.#light.side,
      },
      ones: { depths: puffs.map(({ depth }) => depth) },
      fours: { puffs: puffs.flatMap(({ x, y, radius, eaten }) => [x, y, radius, eaten]) },
    });
    pencil.drawImage(this.#canvas, 0, 0, width, height);
  }

  #shrink(picture: ImageBitmap): Uint8ClampedArray {
    const small = this.#small;
    if (!small) throw new Error('No canvas');
    const rows = Math.max(1, Math.round((COLUMNS * picture.height) / picture.width));
    small.canvas.width = COLUMNS;
    small.canvas.height = rows;
    small.drawImage(picture, 0, 0, COLUMNS, rows);
    return small.getImageData(0, 0, COLUMNS, rows).data;
  }

  /** Changing its size erases it, and what is painted covers all of it anyway. */
  #resize(width: number, height: number): void {
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
  }
}

/** The squares of something that has straight sides. */
function grid(left: number, right: number, top: number, bottom: number): Body {
  const STEP = 0.04;
  const body: Point[] = [];
  for (let y = top + STEP / 2; y < bottom; y += STEP) {
    for (let x = left + STEP / 2; x < right; x += STEP) body.push({ x, y });
  }
  return body;
}
