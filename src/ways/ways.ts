import { Crows } from './crows';
import { Fire } from './fire';
import { Lightning } from './lightning';
import { LogAndSmoke } from './log-and-smoke';
import { Sand } from './sand';
import { Spiral } from './spiral';
import { Water } from './water';
import type { LoudWay, WayName, WayOptions } from './way';

/** How long the graphics can take to be ready, in milliseconds. After that, they fade. */
const SLOW = 10_000;

const MAKE: Readonly<Record<WayName, new (options: WayOptions) => LoudWay>> = {
  smoke: LogAndSmoke,
  crows: Crows,
  spiral: Spiral,
  fire: Fire,
  sand: Sand,
  lightning: Lightning,
  water: Water,
};

interface Opening {
  readonly ready: Promise<LoudWay | undefined>;
  /** Now, also when it was still getting ready. */
  readonly close: () => void;
}

/**
 * The ways of leaving that somebody chose. Only the ones that are used stay open: Chrome lets a worker paint with the
 * graphics card in four places at once, and with another one it takes them away from the oldest, which can be in use.
 */
export class Ways {
  readonly #options: WayOptions;
  readonly #opened = new Map<WayName, Opening>();
  #isClosed = false;

  constructor(options: WayOptions) {
    this.#options = options;
  }

  /**
   * Without graphics for it there is none, and nobody is told: the person fades, which is also a way of leaving. All the
   * others are closed, also the ones that were getting ready, except the ones in `used`. There is none either when it is
   * closed before it is ready.
   */
  open(name: WayName, used: readonly LoudWay[] = []): Promise<LoudWay | undefined> {
    if (this.#isClosed) return Promise.resolve(undefined);
    for (const [other, opening] of this.#opened) {
      if (other === name || used.some((way) => way.name === other)) continue;
      this.#opened.delete(other);
      opening.close();
    }
    const opening = this.#opened.get(name) ?? this.#start(name);
    this.#opened.set(name, opening);
    return opening.ready;
  }

  close(): void {
    this.#isClosed = true;
    for (const opening of this.#opened.values()) opening.close();
    this.#opened.clear();
  }

  #start(name: WayName): Opening {
    const stop = new AbortController();
    let way: LoudWay | undefined;
    const open = async () => {
      try {
        way = new MAKE[name](this.#options);
        await way.open(AbortSignal.any([stop.signal, AbortSignal.timeout(SLOW)]));
        // Not all of them look at the signal.
        stop.signal.throwIfAborted();
        return way;
      } catch (error) {
        way?.close();
        if (!stop.signal.aborted) console.info(`They fade: "${name}" cannot be painted.`, error);
        return undefined;
      }
    };
    return {
      ready: open(),
      close: () => {
        stop.abort();
        way?.close();
      },
    };
  }
}
