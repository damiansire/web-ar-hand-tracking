import { Crows } from './crows';
import { LogAndSmoke } from './log-and-smoke';
import { Spiral } from './spiral';
import type { LoudWay, WayName, WayOptions } from './way';

/** How long the graphics can take to be ready, in milliseconds. After that, they fade. */
const SLOW = 10_000;

const MAKE: Readonly<Record<WayName, new (options: WayOptions) => LoudWay>> = {
  smoke: LogAndSmoke,
  crows: Crows,
  spiral: Spiral,
};

/** The ways of leaving that somebody chose. Each one gets ready once. */
export class Ways {
  readonly #options: WayOptions;
  readonly #closed = new AbortController();
  readonly #opened = new Map<WayName, Promise<LoudWay | undefined>>();

  constructor(options: WayOptions) {
    this.#options = options;
  }

  /** Without graphics for it there is none, and nobody is told: the person fades, which is also a way of leaving. */
  open(name: WayName): Promise<LoudWay | undefined> {
    const opened = this.#opened.get(name) ?? this.#open(name);
    this.#opened.set(name, opened);
    return opened;
  }

  close(): void {
    this.#closed.abort();
    for (const opening of this.#opened.values()) void opening.then((way) => way?.close());
  }

  async #open(name: WayName): Promise<LoudWay | undefined> {
    const { signal } = this.#closed;
    let way: LoudWay | undefined;
    try {
      way = new MAKE[name](this.#options);
      await way.open(AbortSignal.any([signal, AbortSignal.timeout(SLOW)]));
      return way;
    } catch (error) {
      way?.close();
      if (!signal.aborted) console.info(`They fade: "${name}" cannot be painted.`, error);
      return undefined;
    }
  }
}
