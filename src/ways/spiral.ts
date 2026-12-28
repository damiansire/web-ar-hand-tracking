import type { Size } from '../room/size';
import { FADING, type Pencil, type Seeing, type Times } from '../room/vanish';
import { boxOf, findBody, shrink, type Body, type Point } from './body';
import { Paint } from './gl';
import program from './spiral.frag?raw';
import { BACK_SPEED, COMING_BACK, coverAt, LEAVING, SWALLOW, swallowAt } from './swallow';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** How long the arms of the spiral take to turn one radian, in milliseconds. */
const ARM_TURN = 110;

/** The side of the small picture where the person is looked for. */
const COLUMNS = 48;

/** The picture turns into a spiral that swallows the person through one eye. The other way around, it gives them back. */
export class Spiral implements LoudWay {
  readonly name = 'spiral';
  readonly #isCalm: boolean;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  #pictures: readonly WebGLTexture[] = [];
  #eye: Point = { x: 0, y: 0 };
  #leaving = false;
  #since = -Infinity;
  #isLoud = false;

  /** Fails when the computer has no graphics for it, and then somebody has to leave in another way. */
  constructor({ calm = false }: WayOptions = {}) {
    this.#isCalm = calm;
    // Without a graphics card it would take longer to paint than to happen.
    const gl = this.#canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('No graphics for the spiral');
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
    this.#pictures = [this.#makePicture(), this.#makePicture()];
  }

  moving(now: number): boolean {
    return now - this.#since < this.times.whole;
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, { room, person, eyes }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // Without a cut there is nobody to swallow, and they fade. As when the graphics stop, which can be at any moment.
    this.#isLoud = false;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const body = findBody(shrink(this.#small, person, COLUMNS), COLUMNS);
    if (body.length === 0) return;
    this.#eye = eyes?.right ?? headOf(body);
    this.#fill([room, person]);
    this.#isLoud = true;
  }

  paint(pencil: Pencil, { width, height }: Size, now: number): void {
    if (!this.#isLoud) return;
    const since = now - this.#since;
    // Coming back is the same from the end.
    const at = this.#leaving ? since : SWALLOW.still - since * BACK_SPEED;
    if (at <= SWALLOW.from || at >= SWALLOW.still || this.#gl.isContextLost()) return;
    const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)));
    const canvas = this.#canvas;
    const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    this.#paint.paint(wide, high, {
      whole: { room: 0, person: 1 },
      few: {
        ...swallowAt(at),
        eye: [this.#eye.x, this.#eye.y],
        wide: width / height,
        turned: at / ARM_TURN,
      },
    });
    pencil.globalAlpha = coverAt(since, this.#leaving);
    pencil.drawImage(canvas, 0, 0, width, height);
    pencil.globalAlpha = 1;
  }

  close(): void {
    this.#isLoud = false;
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #makePicture(): WebGLTexture {
    const gl = this.#gl;
    const picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Smaller copies of it: near the eye a whole person fits in some pixels.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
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
}

/** The middle of the head, for when no eyes were found. */
export function headOf(body: Body): Point {
  const { top, bottom } = boxOf(body);
  const head = body.filter(({ y }) => y <= top + 0.25 * (bottom - top));
  const mean = (values: readonly number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  return { x: mean(head.map(({ x }) => x)), y: mean(head.map(({ y }) => y)) };
}
