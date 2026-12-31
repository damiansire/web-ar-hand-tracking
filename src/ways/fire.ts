import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { boxOf, findBody, shrink, type Box } from './body';
import {
  BURN,
  burningAt,
  COMING_BACK,
  edgeAt,
  emberAt,
  FRAYED,
  LEAVING,
  lightAt,
  pastAt,
  smokeAt,
  throwEmbers,
  UNEVEN,
  wallAt,
  type Ember,
} from './burn';
import {
  cameraUniforms,
  DEFAULT_CAMERA_MATCH,
  readCameraLook,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import program from './fire.frag?raw';
import { Paint } from './gl';
import { lightOf } from './light';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** The side of the small picture where the person is looked for. */
const COLUMNS = 48;

/** The side of the picture with random numbers. */
const GRAIN = 128;

/** How long an ember leaves a line behind it, in milliseconds. */
const STREAK = 20;

/** The fire of the last time that somebody left or came back in it. */
interface Lit {
  readonly leaving: boolean;
  /** The shape of who is in it, and where they are. */
  readonly person: WebGLTexture;
  readonly box: Box;
  readonly embers: readonly Ember[];
  readonly room: WebGLTexture;
  /** What a white thing looks like in it. */
  readonly white: readonly [number, number, number];
  /** Measured optical and tonal look of the camera. */
  readonly look: CameraLook;
}

/** A fire takes them from below. In another one, that goes up from the floor, they are back. */
export class Fire implements LoudWay {
  readonly name = 'fire';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  #fire: Lit | undefined;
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
    if (!gl) throw new Error('No graphics for the fire');
    this.#gl = gl;
    this.#paint = new Paint(gl, program);
  }

  get isLoud(): boolean {
    return this.#isLoud;
  }

  get times(): Times {
    if (!this.#isLoud) return FADING;
    return this.#leaving ? LEAVING : COMING_BACK;
  }

  async open(signal: AbortSignal): Promise<void> {
    while (!this.#paint.isReady()) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.throwIfAborted();
    }
    this.#makeGrain();
  }

  moving(now: number): boolean {
    const { whole, ends = whole } = this.times;
    return now - this.#since < ends;
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    if (this.#fire)
      for (const old of [this.#fire.person, this.#fire.room]) this.#gl.deleteTexture(old);
    this.#fire = undefined;
    // Without a cut there is nobody to burn, and they fade. As when the graphics stop, which can be at any moment.
    this.#isLoud = false;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const body = findBody(shrink(this.#small, person, COLUMNS), COLUMNS);
    if (body.length === 0) return;
    const box = boxOf(body);
    // The squares are known by their middle, and some hair goes on out of them.
    const more = 1 / this.#small.height;
    this.#fire = {
      leaving,
      person: this.#makePicture(person),
      box: { ...box, top: box.top - more, bottom: box.bottom + more },
      embers: throwEmbers(body, leaving, this.#random),
      room: this.#makePicture(room),
      white: lightOf(shrink(this.#small, room, COLUMNS), COLUMNS, 0.5).colour,
      look: readCameraLook(this.#small, room, this.#cameraMatch()),
    };
    this.#isLoud = true;
  }

  paint(pencil: Pencil, size: Size, now: number): void {
    const at = now - this.#since;
    if (!this.#fire || !this.moving(now) || at <= (this.#leaving ? BURN.from : 0)) return;
    if (!this.#gl.isContextLost()) this.#paintFire(pencil, size, this.#fire, at);
  }

  close(): void {
    this.#isLoud = false;
    this.#fire = undefined;
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #paintFire(pencil: Pencil, { width, height }: Size, fire: Lit, at: number): void {
    const { leaving, person, white } = fire;
    const { left, right, top, bottom } = fire.box;
    this.#paintLight(pencil, { width, height }, fire, at);
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const canvas = this.#canvas;
    const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    const embers = fire.embers.flatMap((ember) => {
      const here = emberAt(ember, at);
      if (!here) return [];
      const { x, y } = emberAt(ember, at - STREAK) ?? here;
      return [{ place: [here.x, here.y, x, y], heat: here.heat, radius: ember.radius }];
    });
    const gl = this.#gl;
    for (const [unit, picture] of [
      [gl.TEXTURE0, person],
      [gl.TEXTURE2, fire.room],
    ] as const) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, picture);
    }
    this.#paint.paint(wide, high, {
      whole: {
        person: 0,
        grain: 1,
        room: 2,
        count: embers.length,
        isBurning: leaving && at < BURN.gone ? 1 : 0,
        isBack: leaving ? 0 : 1,
      },
      few: {
        wide: width / height,
        body: [(left + right) / 2, bottom, Math.max(0.3, bottom - top)],
        now: at / 1000,
        edge: edgeAt(at),
        uneven: UNEVEN,
        light: lightAt(at, leaving),
        wall: wallAt(at, leaving),
        frayed: FRAYED,
        smoke: smokeAt(at, leaving),
        white,
        ...cameraUniforms(fire.look, height),
        seed: Math.floor(at / 33) % 1000,
      },
      ones:
        embers.length > 0
          ? { heats: embers.map(({ heat }) => heat), radii: embers.map(({ radius }) => radius) }
          : {},
      fours: {
        past: pastAt(at, leaving),
        ...(embers.length > 0 && { embers: embers.flatMap(({ place }) => place) }),
      },
    });
    pencil.drawImage(canvas, 0, 0, width, height);
  }

  /** The room is lit by the fire. Under the program and not in it, because coming back that is the camera of now. */
  #paintLight(pencil: Pencil, { width, height }: Size, fire: Lit, at: number): void {
    const { leaving, white } = fire;
    const light = lightAt(at, leaving);
    if (light <= 0) return;
    const { left, right, top, bottom } = fire.box;
    const x = ((left + right) / 2) * height;
    const { low, high } = burningAt(at, leaving);
    const up = Math.min(leaving ? 1 : 0.6, (Math.max(low, 0) + Math.max(high, 0)) / 2 + 0.15);
    const y = (bottom - up * (bottom - top)) * height;
    // In a dark room it is seen much more.
    const dark = Math.max(...white) ** -2.4;
    // A small fire, of somebody who is far, lights less of the room.
    const reach = (0.35 + 0.9 * (bottom - top)) * height;
    const glow = pencil.createRadialGradient(x, y, 0, x, y, reach);
    for (const [far, part] of [
      [0, 1],
      [0.35, 0.72],
      [0.7, 0.3],
      [1, 0.08],
    ] as const) {
      const tone = [0.85, 0.34, 0.05].map((one) => {
        const more = one * part * light * dark;
        return Math.round((255 * more) / (1 + more));
      });
      glow.addColorStop(far, `rgb(${tone.join(' ')})`);
    }
    pencil.save();
    // It makes each colour this many times brighter, as a light does, and black stays black.
    pencil.globalCompositeOperation = 'color-dodge';
    pencil.fillStyle = glow;
    pencil.fillRect(0, 0, width, height);
    pencil.restore();
  }

  #makeGrain(): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    const numbers = Uint8Array.from({ length: GRAIN * GRAIN * 4 }, () => this.#random() * 256);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRAIN, GRAIN, 0, gl.RGBA, gl.UNSIGNED_BYTE, numbers);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  #makePicture(picture: ImageBitmap): WebGLTexture {
    const gl = this.#gl;
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    // Smaller copies of the person are what burns: the flames come out of a soft shape.
    gl.generateMipmap(gl.TEXTURE_2D);
    return made;
  }
}
