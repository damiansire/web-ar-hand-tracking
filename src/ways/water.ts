import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { findBody, shrink } from './body';
import {
  cameraUniforms,
  DEFAULT_CAMERA_MATCH,
  readCameraLook,
  type CameraLook,
  type CameraMatchSettings,
} from './camera-look';
import type { Field } from './field';
import { Paint } from './gl';
import { lightOf, type Light } from './light';
import {
  COMING_BACK,
  dropsAt,
  fieldFor,
  LEAVING,
  melt,
  momentAt,
  POUR,
  RISE,
  WET,
  wetOver,
  type Water as Poured,
} from './pour';
import program from './water.frag?raw';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** In how many squares the person is looked for. */
const SQUARES = 5000;

interface Turn {
  readonly water: Poured;
  readonly field: Field;
  readonly light: Light;
  readonly look: CameraLook;
}

/** They turn into water, and it falls. When they come back, it rises from the floor and takes their shape. */
export class Water implements LoudWay {
  readonly name = 'water';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  #pictures: readonly WebGLTexture[] = [];
  #turn: Turn | undefined;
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
    if (!gl) throw new Error('No graphics for the water');
    this.#gl = gl;
    this.#paint = new Paint(gl, program);
  }

  get isLoud(): boolean {
    return this.#turn !== undefined;
  }

  get times(): Times {
    if (!this.#turn) return FADING;
    return this.#leaving ? LEAVING : COMING_BACK;
  }

  async open(signal: AbortSignal): Promise<void> {
    while (!this.#paint.isReady()) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.throwIfAborted();
    }
    const { LINEAR, LINEAR_MIPMAP_LINEAR } = this.#gl;
    // The room and the person have smaller copies: what shines in the water is a room without its details.
    this.#pictures = [LINEAR_MIPMAP_LINEAR, LINEAR_MIPMAP_LINEAR, LINEAR, LINEAR].map((small) =>
      this.#makePicture(small),
    );
  }

  moving(now: number): boolean {
    return now - this.#since < (this.#turn ? this.#still : FADING.whole);
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // Without a cut there is nobody to turn into water, and they fade. As when the graphics stop, which can be at any moment.
    this.#turn = undefined;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const wide = person.width / person.height;
    const columns = Math.round(Math.sqrt(SQUARES * wide));
    const body = findBody(shrink(this.#small, person, columns), columns);
    if (body.length === 0) return;
    const water = melt(body, columns, this.#small.height, this.#random);
    const light = lightOf(shrink(this.#small, room, columns), columns, water.middle / water.wide);
    const look = readCameraLook(this.#small, room, this.#cameraMatch());
    this.#fill([room, person]);
    this.#turn = { water, light, look, field: fieldFor(water) };
  }

  paint(pencil: Pencil, { width, height }: Size, now: number): void {
    const at = now - this.#since;
    const from = this.#leaving ? POUR.from : RISE.from;
    if (!this.#turn || at <= from || at >= this.#still || this.#gl.isContextLost()) return;
    const { water, light, look, field } = this.#turn;
    field.clear();
    for (const drop of dropsAt(water, at, this.#leaving)) field.add(drop);
    this.#pour(field);
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const canvas = this.#canvas;
    const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    const isClearing = !this.#leaving && at >= RISE.clears;
    if (isClearing) this.#see(pencil.canvas);
    this.#paint.paint(wide, high, {
      whole: { room: 0, person: 1, water: 2, camera: 3, isClearing: isClearing ? 1 : 0 },
      few: {
        ...momentAt(at, this.#leaving),
        wide: width / height,
        squares: [field.columns, field.rows],
        apart: water.apart,
        seconds: at / 1000,
        light: light.colour,
        side: light.side,
        ...cameraUniforms(look, height),
      },
      // Nothing splashes when they come back.
      fours: {
        wet: this.#leaving
          ? wetOver(water, at, width / height)
          : new Array<number>(WET * 4).fill(0),
      },
    });
    pencil.drawImage(canvas, 0, 0, width, height);
  }

  close(): void {
    this.#turn = undefined;
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  get #still(): number {
    return this.#leaving ? POUR.still : RISE.still;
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

  #fill(pictures: readonly ImageBitmap[]): void {
    const gl = this.#gl;
    pictures.forEach((picture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.#pictures[i] ?? null);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }

  /** What is under the water when it clears is the camera of now, and it was just painted there. */
  #see(under: Pencil['canvas']): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.#pictures[3] ?? null);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
  }

  #pour({ columns, rows, squares }: Field): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.#pictures[2] ?? null);
    // Halves of a number are enough, and all graphics can mix them.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, columns, rows, 0, gl.RG, gl.FLOAT, squares);
  }
}
