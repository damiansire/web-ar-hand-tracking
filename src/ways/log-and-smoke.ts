import type { Size } from '../room/size';
import { FADING, mixAt, type Pencil, type Seeing, type Times } from '../room/vanish';
import barkProgram from './bark.frag?raw';
import { findBody, shrink, type Body, type Point } from './body';
import {
  applyCanvasGrain,
  blurPixels,
  cameraUniforms,
  DEFAULT_CAMERA_MATCH,
  NEUTRAL_LOOK,
  readCameraLook,
  withOpticalBlur,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import { Paint } from './gl';
import { envLightOf, envUniforms, lightOf, NEUTRAL_ENV, type Light, type RoomEnv } from './light';
import logProgram from './log.frag?raw';
import { FALL, placeLog, poseAt, REST, type Log } from './log';
import smokeProgram from './smoke.frag?raw';
import { burst, COVERED, dust, floated, MOST, puffAt, type Puff } from './smoke';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and is sharper than what the camera gives around it. */
const PIXELS = 960 * 540;

/** The side of the small pictures where the person and the light are looked for. */
const COLUMNS = 48;

/** The bark is painted once, this large and with this many radii of the log from bottom to top. */
const BARK = { side: 1024, tall: 7.5 };

/** What is seen of the log in its picture: the left, bottom, right and top, in radii from its foot. */
const VIEW = { left: -1.5, bottom: -0.5, right: 2, over: 0.5 };

/** Maximum render height of the log shader before downsampling to the display size. */
const LOG_PIXELS = 900;

/** They leave in a cloud of smoke, and a log falls where they were. In another cloud, they are back. */
export class LogAndSmoke implements LoudWay {
  readonly name = 'smoke';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #programs: { readonly bark: Paint; readonly log: Paint; readonly smoke: Paint };
  /** What the log looks like, cached at the display scale it was last painted at. */
  #logPicture: { readonly canvas: OffscreenCanvas; readonly height: number } | undefined;
  readonly #small = new OffscreenCanvas(1, 1);
  #puffs: Puff[] = [];
  #log: Log | undefined;
  #light: Light = { colour: [1, 1, 1], side: 0 };
  #env: RoomEnv = NEUTRAL_ENV;
  #look: CameraLook = NEUTRAL_LOOK;
  #grainSeed = 1;
  #middle: Point = { x: 0, y: 0 };
  #leaving = false;
  #since = -Infinity;
  #isLoud = false;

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
    if (!gl) throw new Error('No graphics for the smoke');
    this.#gl = gl;
    this.#programs = {
      bark: new Paint(gl, barkProgram),
      log: new Paint(gl, logProgram),
      smoke: new Paint(gl, smokeProgram),
    };
  }

  get isLoud(): boolean {
    return this.#isLoud;
  }

  get times(): Times {
    return this.#isLoud ? COVERED : FADING;
  }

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

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // The graphics can stop at any moment. Then they fade, and only a log that was already there is seen.
    const isLost = this.#gl.isContextLost();
    this.#isLoud = !this.#isCalm && !isLost;
    if (isLost && leaving) this.#log = undefined;
    if (isLost) return;
    const wide = room.width / room.height;
    this.#look = readCameraLook(this.#small, room, this.#cameraMatch());
    let body = person ? findBody(shrink(this.#small, person, COLUMNS), COLUMNS) : [];
    // Without a cut the whole picture changes, and all of it has to be covered.
    if (body.length === 0) body = grid(0, wide, 0, 1);
    if (leaving) {
      this.#log = placeLog(body);
      this.#logPicture = undefined;
      this.#grainSeed = Math.floor(this.#random() * 1e9) + 1;
      const roomSmall = shrink(this.#small, room, COLUMNS);
      const spot = this.#log.foot.x / wide;
      this.#light = lightOf(roomSmall, COLUMNS, spot);
      this.#env = envLightOf(roomSmall, COLUMNS, spot);
    } else if (this.#log) {
      // Whoever comes back may not be where they were, and the log has to be covered too.
      const { foot, tall, radius } = this.#log;
      const [left, right] = [foot.x - radius, foot.x + radius * VIEW.right];
      body = [...body, ...grid(left, right, foot.y - tall, Math.min(1, foot.y))];
      const roomSmall = shrink(this.#small, room, COLUMNS);
      const spot = foot.x / wide;
      this.#light = lightOf(roomSmall, COLUMNS, spot);
      this.#env = envLightOf(roomSmall, COLUMNS, spot);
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

  /**
   * Renders the log at 2x display resolution for clean anti-aliased silhouettes, then downsamples it to 1:1
   * display pixels with the room's measured optical blur and sensor grain baked in once.
   */
  #paintLog({ foot, tall, radius }: Log, frameHeight: number): OffscreenCanvas {
    const { left, bottom, right, over } = VIEW;
    const top = tall / radius + over;
    const close = Math.min(1, Math.max(0, (foot.y - 0.82) / 0.18));
    const down = 0.26 - 0.12 * close;
    const displayHeight = Math.max(
      64,
      Math.min(LOG_PIXELS, Math.round((top - bottom) * radius * frameHeight)),
    );
    const displayWidth = Math.max(
      32,
      Math.round((displayHeight * (right - left)) / (top - bottom)),
    );
    const renderHeight = Math.min(LOG_PIXELS, displayHeight * 2);
    const renderWidth = Math.round((renderHeight * (right - left)) / (top - bottom));
    this.#resize(renderWidth, renderHeight);
    this.#programs.log.paint(renderWidth, renderHeight, {
      whole: { bark: 0 },
      few: {
        view: [left, bottom, right, top],
        tall: tall / radius,
        barkTall: BARK.tall,
        light: this.#light.colour,
        side: this.#light.side,
        down,
        ...envUniforms(this.#env),
        camBlack: this.#look.black,
        camWhite: this.#look.white,
        camTint: this.#look.tint,
        camSat: this.#look.saturation,
      },
    });
    const picture = new OffscreenCanvas(displayWidth, displayHeight);
    // In memory, to still have it if the graphics stop.
    const ctx = picture.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.imageSmoothingQuality = 'high';
      const blurPx = blurPixels(this.#look, frameHeight);
      withOpticalBlur(ctx, blurPx, () => {
        ctx.drawImage(this.#canvas, 0, 0, displayWidth, displayHeight);
      });
      applyCanvasGrain(picture, this.#look.grain, this.#grainSeed);
    }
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
    // Re-bake only if uncached or the output canvas height changed meaningfully.
    if (
      (!this.#logPicture || Math.abs(this.#logPicture.height - height) > 16) &&
      !this.#gl.isContextLost()
    ) {
      this.#logPicture = { canvas: this.#paintLog(this.#log, height), height };
    }
    const picture = this.#logPicture?.canvas;
    if (!picture) return;

    pencil.save();
    pencil.globalAlpha = seen;
    pencil.translate(foot.x * height, foot.y * height);

    // Directional cast shadow shifted opposite the room's brightest side, multiplied so real floor texture stays visible.
    const high = Math.min(1, pose.lift / tall);
    const shiftX = -this.#env.keyDir[0] * radius * height * (0.38 + 0.5 * high);
    pencil.save();
    pencil.translate(shiftX, 0);
    pencil.scale(radius * height * 2.05 * (1 + high), radius * height * 0.52 * (1 + high));
    pencil.globalCompositeOperation = 'multiply';
    const shadow = pencil.createRadialGradient(0, 0, 0, 0, 0, 1);
    const baseAlpha = (0.28 + 0.24 * this.#env.contrast) * (1 - high);
    const [sr, sg, sb] = this.#look.black.map((c) => Math.round(c * 0.7 * 255));
    shadow.addColorStop(
      0.2,
      `rgb(${String(sr)} ${String(sg)} ${String(sb)} / ${String(Math.max(0.14, baseAlpha))})`,
    );
    shadow.addColorStop(1, `rgb(${String(sr)} ${String(sg)} ${String(sb)} / 0)`);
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
        ...envUniforms(this.#env),
        ...cameraUniforms(this.#look, height),
        seed: Math.floor(now / 33) % 1000,
      },
      ones: { depths: puffs.map(({ depth }) => depth) },
      fours: { puffs: puffs.flatMap(({ x, y, radius, eaten }) => [x, y, radius, eaten]) },
    });
    withOpticalBlur(pencil, blurPixels(this.#look, height, 0.8), () => {
      pencil.drawImage(this.#canvas, 0, 0, width, height);
    });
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
