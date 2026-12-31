import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { findBody, shrink } from './body';
import {
  blurPixels,
  cameraUniforms,
  DEFAULT_CAMERA_MATCH,
  NEUTRAL_LOOK,
  readCameraLook,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import { Paint } from './gl';
import { lightOf } from './light';
import program from './sand.frag?raw';
import { COMING_BACK, LEAVES, LEAVING, RETURNS, sandAt, standOf, tonesOf } from './statue';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** The side of the small pictures where the person and the light are looked for. */
const COLUMNS = 48;

/** The side of the picture of the grains, and how large each one is: of the height of what is painted, and in pixels at least. */
const GRAINS = { side: 256, size: 1 / 520, least: 1.3 };

/** Sand climbs somebody until they are a statue, and it falls. When they come back, it falls off them. */
export class Sand implements LoudWay {
  readonly name = 'sand';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  #pictures: readonly WebGLTexture[] = [];
  /** What does not change until they turn again. */
  #fixed: Readonly<Record<string, number | readonly number[]>> = {};
  #look: CameraLook = NEUTRAL_LOOK;
  #tall = 1;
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
    if (!gl) throw new Error('No graphics for the sand');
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
    const { CLAMP_TO_EDGE, REPEAT } = this.#gl;
    this.#pictures = [CLAMP_TO_EDGE, CLAMP_TO_EDGE, REPEAT].map((edge) => this.#makePicture(edge));
    this.#fillGrains();
  }

  moving(now: number): boolean {
    // The camera is already seen while the last of the sand falls off them.
    const { whole } = this.times;
    return now - this.#since < (this.#isLoud && !this.#leaving ? RETURNS.still : whole);
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // Without a cut there is nobody to cover, and they fade. As when the graphics stop, which can be at any moment.
    this.#isLoud = false;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const seen = shrink(this.#small, person, COLUMNS);
    const body = findBody(seen, COLUMNS);
    if (body.length === 0) return;
    const { foot, tall, broad } = standOf(body, 1 / this.#small.height);
    const wide = person.width / person.height;
    const light = lightOf(shrink(this.#small, room, COLUMNS), COLUMNS, foot.x / wide);
    this.#look = readCameraLook(this.#small, room, this.#cameraMatch());
    this.#tall = tall;
    this.#fixed = {
      foot: [foot.x, foot.y],
      tall,
      broad,
      tones: tonesOf(seen),
      // Sand gives back less of it than a white thing, and in a dark room it would shine.
      light: light.colour.map((part) => part ** 1.5),
      side: light.side,
      // To the nearest edge of the picture.
      blow: foot.x < wide / 2 ? -1 : 1,
    };
    this.#fill([room, person]);
    this.#isLoud = true;
  }

  paint(pencil: Pencil, { width, height }: Size, now: number): void {
    const since = now - this.#since;
    const until = this.#leaving ? LEAVES.still : RETURNS.still;
    const from = this.#leaving ? LEAVES.from : 0;
    if (!this.#isLoud || since <= from || since >= until || this.#gl.isContextLost()) return;
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const canvas = this.#canvas;
    const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    // Soften grain frequency slightly on soft webcams so individual sand pixels do not sparkle sharper than the lens.
    const softness = 1 + Math.min(0.65, blurPixels(this.#look, height) * 0.32);
    const grain = Math.max(GRAINS.least, high * GRAINS.size) * softness;
    this.#paint.paint(wide, high, {
      whole: { room: 0, person: 1, grains: 2 },
      few: {
        ...this.#fixed,
        ...sandAt(since, this.#leaving),
        ...cameraUniforms(this.#look, height),
        seed: Math.floor(since / 33) % 1000,
        // Of what is painted, and not of the cut: its sides are rounded, and it is stretched to fit.
        wide: width / height,
        fine: (this.#tall * high) / grain / GRAINS.side,
      },
    });
    pencil.drawImage(canvas, 0, 0, width, height);
  }

  close(): void {
    this.#isLoud = false;
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #makePicture(edge: number): WebGLTexture {
    const gl = this.#gl;
    const picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
    // Smaller copies of it: the shape of the statue comes from them.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return picture;
  }

  /** They are painted once, and after that they only move: with others in each picture they would blink. */
  #fillGrains(): void {
    const gl = this.#gl;
    const { side } = GRAINS;
    const luck = Uint8Array.from({ length: side * side * 4 }, () => this.#random() * 256);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.#pictures[2] ?? null);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, luck);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #fill(pictures: readonly ImageBitmap[]): void {
    const gl = this.#gl;
    pictures.forEach((picture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.#pictures[i] ?? null);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }
}
