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
import { Paint, Particles } from './gl';
import { envLightOf, envUniforms, lightOf, NEUTRAL_ENV, type RoomEnv } from './light';
import grainFrag from './sand-grains.frag?raw';
import { buildGrainCloud, PILE_BINS } from './sand-grains';
import grainVert from './sand-grains.vert?raw';
import program from './sand.frag?raw';
import { COMING_BACK, LEAVES, LEAVING, RETURNS, sandAt, standOf, tonesOf } from './statue';
import type { LoudWay, WayOptions } from './way';

/** With more pixels it takes longer, and it is what most cameras give. */
const PIXELS = 1280 * 720;

/** The side of the small pictures where the room light is looked for. */
const COLUMNS = 48;

/** Higher resolution cutout sampling so emitted sand grains follow the real silhouette and colours. */
const GRAIN_COLUMNS = 128;

/** The side of the picture of the grains, and how large each one is: of the height of what is painted, and in pixels at least. */
const GRAINS = { side: 256, size: 1 / 520, least: 1.3 };

/** The person crumbles organically into gravity-driven sand grains that pile up with a natural angle of repose. */
export class Sand implements LoudWay {
  readonly name = 'sand';
  readonly #isCalm: boolean;
  readonly #random: () => number;
  readonly #cameraMatch: () => CameraMatchSettings;
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #small = new OffscreenCanvas(1, 1);
  readonly #gl: WebGL2RenderingContext;
  readonly #paint: Paint;
  readonly #grains: Particles;
  #pictures: readonly WebGLTexture[] = [];
  /** What does not change until they turn again. */
  #fixed: Readonly<Record<string, number | readonly number[]>> = {};
  #env: RoomEnv = NEUTRAL_ENV;
  #look: CameraLook = NEUTRAL_LOOK;
  #pile: Float32Array = new Float32Array(PILE_BINS);
  #grainCount = 0;
  #sourceWide = 16 / 9;
  #footX = 0.5;
  #floorY = 1;
  #light: readonly [number, number, number] = [1, 1, 1];
  #blow = 1;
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
    this.#grains = new Particles(gl, grainVert, grainFrag);
  }

  get isLoud(): boolean {
    return this.#isLoud;
  }

  get times(): Times {
    if (!this.#isLoud) return FADING;
    return this.#leaving ? LEAVING : COMING_BACK;
  }

  async open(signal: AbortSignal): Promise<void> {
    while (!this.#paint.isReady() || !this.#grains.isReady()) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.throwIfAborted();
    }
    const { CLAMP_TO_EDGE, REPEAT } = this.#gl;
    this.#pictures = [CLAMP_TO_EDGE, CLAMP_TO_EDGE, REPEAT].map((edge) => this.#makePicture(edge));
    this.#fillGrains();
  }

  moving(now: number): boolean {
    const { whole } = this.times;
    return now - this.#since < (this.#isLoud && !this.#leaving ? RETURNS.still : whole);
  }

  shake(): number {
    return 0;
  }

  turn(leaving: boolean, { room, person }: Seeing, now: number): void {
    this.#leaving = leaving;
    this.#since = now;
    // Without a cut there is nobody to dissolve, and they fade. As when the graphics stop, which can be at any moment.
    this.#isLoud = false;
    if (this.#isCalm || !person || this.#gl.isContextLost()) return;
    const seen = shrink(this.#small, person, COLUMNS);
    const body = findBody(seen, COLUMNS);
    if (body.length === 0) return;
    const stand = standOf(body, 1 / this.#small.height);
    const { foot, tall, broad } = stand;
    const wide = person.width / person.height;
    this.#sourceWide = wide;
    const roomSmall = shrink(this.#small, room, COLUMNS);
    const spot = foot.x / wide;
    const light = lightOf(roomSmall, COLUMNS, spot);
    this.#env = envLightOf(roomSmall, COLUMNS, spot);
    this.#look = readCameraLook(this.#small, room, this.#cameraMatch());
    this.#tall = tall;
    this.#footX = foot.x;
    this.#floorY = Math.min(1.01, foot.y);
    // Sand gives back less light than a white surface, and in a dark room it would shine.
    const sandLight = light.colour.map((part) => part ** 1.5) as [number, number, number];
    this.#light = sandLight;
    this.#blow = foot.x < wide / 2 ? -1 : 1;

    const dense = shrink(this.#small, person, GRAIN_COLUMNS);
    const cloud = buildGrainCloud(dense, GRAIN_COLUMNS, stand, wide, this.#random);
    this.#pile = cloud.pile;
    this.#grainCount = cloud.count;
    this.#grains.upload(cloud.data, [2, 2, 4, 4]);

    this.#fixed = {
      foot: [foot.x, foot.y],
      tall,
      broad,
      tones: tonesOf(seen),
      light: sandLight,
      side: light.side,
      blow: this.#blow,
      floorY: this.#floorY,
      isLeaving: leaving ? 1 : 0,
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
    const softness = 1 + Math.min(0.65, blurPixels(this.#look, height) * 0.32);
    const grain = Math.max(GRAINS.least, high * GRAINS.size) * softness;
    const state = sandAt(since, this.#leaving);
    const aspect = width / height;
    const seed = Math.floor(since / 33) % 1000;
    const cam = cameraUniforms(this.#look, height);
    const env = envUniforms(this.#env);

    this.#gl.clearColor(0, 0, 0, 0);
    this.#gl.clear(this.#gl.COLOR_BUFFER_BIT);

    this.#paint.paint(wide, high, {
      whole: { room: 0, person: 1, grains: 2 },
      few: {
        ...this.#fixed,
        time: state.time,
        erode: state.erode,
        pileGrow: state.pile,
        wind: state.wind,
        gust: state.gust,
        dust: state.dust,
        gather: state.gather,
        shed: state.shed,
        shut: state.shut,
        ...env,
        ...cam,
        seed,
        wide: aspect,
        sourceWide: this.#sourceWide,
        fine: (this.#tall * high) / grain / GRAINS.side,
      },
      ones: { pile: Array.from(this.#pile) },
    });

    this.#grains.paint(wide, high, this.#grainCount, {
      few: {
        wide: aspect,
        sourceWide: this.#sourceWide,
        footX: this.#footX,
        floorY: this.#floorY,
        isLeaving: this.#leaving ? 1 : 0,
        time: state.time,
        pileGrow: state.pile,
        pileBuild: state.pileBuild,
        wind: state.wind,
        gust: state.gust,
        gather: state.gather,
        shed: state.shed,
        blow: this.#blow,
        light: this.#light,
        ...env,
        ...cam,
        seed,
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return picture;
  }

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
