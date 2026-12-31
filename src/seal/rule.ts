/** When a seal counts. Changing a number here means measuring again: see docs/choices.md. */
export const RULE = {
  /** A score that starts a seal. */
  enter: 0.35,
  /** Once started, the lowest score that keeps it going. */
  stay: 0.18,
  /** How long it has to be held, in milliseconds. */
  hold: 1000,
  /** Bad readings in the middle are forgiven for this long. */
  grace: 350,
  /** Nobody looked for this long, for example with the tab hidden: what came before does not count. */
  blind: 1000,
} as const;

/**
 * How long from one look to the next, in milliseconds. Reading costs, and nearly all the time nobody is
 * doing the seal.
 */
export const PACE = { nothing: 220, something: 100 } as const;

export interface Watched {
  /** From 0 to 1, how much of the hold is done. */
  readonly held: number;
  /** True in the one reading that completes the seal. */
  readonly fired: boolean;
  /** How long to wait before the next look, in milliseconds. */
  readonly wait: number;
}

/** Follows the scores of the readings and says when a seal was held. The hands have to go down between two. */
export class SealWatch {
  /** When the seal that is going on started. */
  #since: number | undefined;
  #lastGood = 0;
  #lastLook = -Infinity;
  /** Whether the last reading was a bad one. */
  #missed = false;
  #armed = true;

  /** `at` is the moment of the picture in milliseconds, not the moment its reading arrived. */
  see(score: number, at: number): Watched {
    if (at - this.#lastLook > RULE.blind) {
      // Nobody saw the hands go down either, so it does not arm: one seal would fire twice.
      this.#since = undefined;
      this.#lastGood = at;
      this.#missed = false;
    }
    this.#lastLook = at;

    const bad = score < RULE.stay;
    if (at - this.#lastGood > RULE.grace) {
      // A slow computer can take this long between two good readings, and nothing was missed.
      if (bad || this.#missed) this.#since = undefined;
      // One bad reading can be a mistake of the model. Two in a row are the hands that went down.
      if (bad && this.#missed) this.#armed = true;
    }
    this.#missed = bad;
    if (!bad) this.#lastGood = at;
    if (score >= RULE.enter) this.#since ??= at;

    const over = this.#since === undefined && this.#armed;
    const wait = bad && over ? PACE.nothing : PACE.something;
    if (this.#since === undefined || !this.#armed) return { held: 0, fired: false, wait };
    const held = Math.min(1, (this.#lastGood - this.#since) / RULE.hold);
    const fired = held === 1;
    if (fired) this.#armed = false;
    return { held, fired, wait };
  }
}
