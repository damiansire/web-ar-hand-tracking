import type { Cutter } from './cutter';
import type { Cut } from './messages';

interface Going {
  readonly cut: Promise<Cut | undefined>;
  dropped: boolean;
}

/**
 * Cuts while the seal is still being held, because a cut takes most of that second. The worker makes one at
 * a time, so a cut that nobody wants anymore has to end before the next one starts.
 */
export class CutAhead {
  readonly #cutter: Pick<Cutter, 'cut'>;
  readonly #look: () => Promise<ImageBitmap>;
  #going: Going | undefined;
  #before: Promise<unknown> = Promise.resolve();

  /** `look` gives the picture of the camera at that moment. */
  constructor(cutter: Pick<Cutter, 'cut'>, look: () => Promise<ImageBitmap>) {
    this.#cutter = cutter;
    this.#look = look;
  }

  /** Call it as often as wanted: there is only one until it is taken or dropped. */
  start(): void {
    if (this.#going) return;
    const going: Going = {
      dropped: false,
      cut: this.#before
        // Dropped before its turn, it would only make the next one wait.
        .then(async () => (going.dropped ? undefined : this.#cutter.cut(await this.#look())))
        .catch((error: unknown) => {
          // Leaving without a cut is not as nice, but the person asked to leave.
          if (!going.dropped) console.warn('The person was not cut out.', error);
          return undefined;
        }),
    };
    this.#going = going;
  }

  /** The seal was let go before its time, or nobody waits for the cut anymore. */
  drop(): void {
    if (!this.#going) return;
    this.#going.dropped = true;
    this.#before = this.#going.cut.then(throwAway);
    this.#going = undefined;
  }

  /** Waits until the cutter is free, after what was dropped. */
  async free(): Promise<void> {
    await this.#before;
  }

  /** The cut, or nothing if it fails, is dropped, or takes longer than `limit` milliseconds from now. */
  async take(limit: number): Promise<Cut | undefined> {
    this.start();
    const going = this.#going;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        resolve(undefined);
      }, limit);
    });
    const cut = await Promise.race([going?.cut, late]);
    clearTimeout(timer);
    if (going?.dropped) return undefined;
    if (cut) {
      this.#going = undefined;
    } else {
      console.info('They leave without the cut: it failed, or it is late.');
      this.drop();
    }
    return cut;
  }
}

export function throwAway(cut: Cut | undefined): void {
  cut?.person.close();
  cut?.room.close();
}
