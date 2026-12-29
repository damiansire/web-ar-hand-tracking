import { CutAhead } from '../room/ahead';
import { glance, sizeOf } from '../room/capture';
import type { Cutter } from '../room/cutter';
import { Leaving, type Moment } from '../room/leaving';
import { hasSameShape, type Size } from '../room/size';
import { Vanish } from '../room/vanish';
import { fit } from '../seal/picture';
import type { SealReader } from '../seal/reader';
import { watchSeal, type Look } from '../seal/watch';
import type { LoudWay } from '../ways/way';
import type { Camera } from './camera';
import type { News } from './messages';
import { Painter } from './painter';

export interface Tools {
  readonly camera: Camera;
  readonly reader: SealReader;
  readonly cutter: Cutter;
  readonly tell: (news: News) => void;
}

/** From a photo of the empty room until another one is needed: the seal takes the person out of the call, and back. */
export class Round {
  readonly #tools: Tools;
  readonly #over = new AbortController();
  readonly #painter = new Painter();
  readonly #vanish: Vanish<LoudWay>;
  readonly #ahead: CutAhead;
  readonly #leaving: Leaving<Look>;
  readonly #size: Size;
  /** Of the last picture of the camera. */
  #seen: Size;
  #isPainting = false;
  #told: Moment = 'looking';

  /** Takes the photo, which the cutter already has. Without a way, they fade. */
  constructor(photo: ImageBitmap, tools: Tools, way: LoudWay | undefined) {
    this.#tools = tools;
    this.#size = { width: photo.width, height: photo.height };
    this.#seen = this.#size;
    this.#vanish = new Vanish(photo, way);
    const { tell, camera, cutter } = tools;
    this.#ahead = new CutAhead(cutter, async () => {
      const frame = await camera.next();
      try {
        return await glance(frame, sizeOf(frame));
      } finally {
        frame.close();
      }
    });
    const scene = {
      hasTurned: () => !hasSameShape(this.#seen, this.#size),
      askForAnother: () => {
        this.close();
        tell({ news: 'turned', shape: this.#seen });
      },
      tell: (moment: Moment) => {
        // It comes with each look, and the panel only has to know when it changes.
        if (moment === this.#told) return;
        this.#told = moment;
        tell({ news: moment });
      },
      follow: ({ held }: Look) => {
        tell({ news: 'held', held });
      },
      turned: () => {
        void this.#paint();
        const { way, gone } = this.#vanish;
        if (!way?.isLoud) return;
        tell({ news: 'loud', way: way.name, leaving: gone });
        camera.hear(way.name, gone);
      },
    };
    this.#leaving = new Leaving(this.#vanish, this.#ahead, scene, this.#over.signal);
  }

  /** Until it is closed, and nobody uses the tools anymore. Fails when the seal cannot be read. */
  async run(): Promise<void> {
    const { camera, reader, tell } = this.#tools;
    tell({ news: 'looking' });
    await watchSeal(
      async () => {
        const frame = await camera.next();
        const at = performance.now();
        this.#seen = sizeOf(frame);
        try {
          return { picture: await glance(frame, fit(this.#seen.width, this.#seen.height)), at };
        } finally {
          frame.close();
        }
      },
      reader,
      this.#over.signal,
      (look) => {
        this.#leaving.see(look);
      },
    );
    await this.#ahead.free();
  }

  /** They cannot be closed yet. */
  get used(): readonly LoudWay[] {
    return this.#vanish.used;
  }

  /** From the next time that they leave. */
  use(way: LoudWay | undefined): void {
    this.#vanish.use(way);
  }

  /** For who cannot do the seal, or does not want to. */
  turn(): void {
    void this.#leaving.turn();
  }

  comeBack(): void {
    if (this.#vanish.gone) this.turn();
  }

  /** The call has its camera again. */
  close(): void {
    if (this.#over.signal.aborted) return;
    this.#over.abort();
    this.#tools.camera.uncover();
    this.#tools.camera.hush();
    this.#vanish.close();
  }

  /** Until nothing moves. What was painted last stays in the call, without asking for anything else. */
  async #paint(): Promise<void> {
    // The one that is going on paints this too.
    if (this.#isPainting) return;
    this.#isPainting = true;
    const { camera } = this.#tools;
    const isOver = () => this.#over.signal.aborted;
    while (!isOver()) {
      const frame = await camera.next();
      const now = performance.now();
      const isLast = !this.#vanish.moving(now);
      if (isOver() || this.#vanish.here(now)) {
        frame.close();
        break;
      }
      const painted = await this.#painter.paint(this.#size, (pencil) => {
        this.#vanish.paint(pencil, frame, this.#size, now);
      });
      frame.close();
      if (isOver()) break;
      if (painted) camera.cover(painted.data, painted.init);
      // They could have turned again while it was painted.
      if (painted && isLast && !this.#vanish.moving(performance.now())) break;
    }
    this.#isPainting = false;
    if (!isOver() && !this.#vanish.gone) camera.uncover();
  }
}
