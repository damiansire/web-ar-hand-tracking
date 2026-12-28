import type { Watched } from '../seal/rule';
import { throwAway, type CutAhead } from './ahead';
import type { Vanish } from './vanish';

/** How long a cut can be waited for once the seal is done, in milliseconds. After that, they leave without. */
const LATE = 1500;

/** What the person has to know: what to do now, or what just happened. */
export type Moment = 'looking' | 'holding' | 'gone' | 'back';

/** Where it happens. The page and the call show it each in its own way. */
export interface Scene<Look extends Watched> {
  /** Whether the picture has another shape than the photo, which then is of no use. */
  hasTurned(): boolean;
  /** Another photo is needed, and nothing else is going to happen with this one. */
  askForAnother(): void;
  tell(moment: Moment): void;
  /** One look for the seal, only when it counts. */
  follow(look: Look): void;
  /** They just left or came back, and from now on it has to be painted. */
  turned(): void;
}

/** The seal makes the person vanish, and the next one brings them back. */
export class Leaving<Look extends Watched> {
  readonly #vanish: Vanish;
  readonly #ahead: CutAhead;
  readonly #scene: Scene<Look>;
  readonly #signal: AbortSignal;
  #moment: Moment = 'looking';
  #turning = false;
  #again = false;

  /** `signal` ends it at any moment. */
  constructor(vanish: Vanish, ahead: CutAhead, scene: Scene<Look>, signal: AbortSignal) {
    this.#vanish = vanish;
    this.#ahead = ahead;
    this.#scene = scene;
    this.#signal = signal;
    signal.addEventListener('abort', () => {
      ahead.drop();
    });
  }

  see(look: Look): void {
    // Whoever starts another seal while the cut arrives thinks that the first one did not count.
    if (this.#turning || (this.#again && look.held > 0)) {
      this.#again = true;
      return;
    }
    this.#again = false;
    this.#scene.follow(look);
    if (this.#scene.hasTurned()) {
      // Who is gone does not come back because of that.
      if (!this.#vanish.gone || look.fired) {
        this.#scene.askForAnother();
        return;
      }
      this.#ahead.drop();
      this.#scene.tell(this.#moment);
      return;
    }
    if (look.fired) {
      void this.turn();
      return;
    }
    if (look.held > 0) this.#ahead.start();
    else this.#ahead.drop();
    this.#scene.tell(look.held > 0 ? 'holding' : this.#moment);
  }

  /** Leaves, or comes back. It does nothing while somebody is already turning, or after the end. */
  async turn(): Promise<void> {
    if (this.#turning || this.#signal.aborted) return;
    this.#turning = true;
    // It can end while something is waited for.
    const isOver = () => this.#signal.aborted;
    const busyFor = () => this.#vanish.busyFor(performance.now());
    while (!isOver() && busyFor() > 0) {
      // Turning now would cut off how they left, and a cut of now would be old at the end of it.
      this.#ahead.drop();
      await new Promise((resolve) => setTimeout(resolve, busyFor()));
    }
    const cut = isOver() ? undefined : await this.#ahead.take(LATE);
    this.#turning = false;
    if (isOver() || this.#scene.hasTurned()) {
      throwAway(cut);
      if (!isOver()) this.#scene.askForAnother();
      return;
    }
    this.#vanish.turn(cut, performance.now());
    this.#moment = this.#vanish.gone ? 'gone' : 'back';
    this.#scene.tell(this.#moment);
    this.#scene.turned();
  }
}
