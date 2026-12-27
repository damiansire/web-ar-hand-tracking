/** How it went, for whoever sent the link. It is only text to copy: the page sends nothing. */
export interface Result {
  readonly outs: number;
  readonly wanted: number;
  /** Missing when it ended before the first reading. */
  readonly reads?: {
    /** The highest score, which says how far it was when it did not work. */
    readonly best: number;
    /** The middle time of one reading, in milliseconds. */
    readonly took: number;
  };
  readonly browser: string;
  /** What broke, if something did, in the words of whoever has to fix it. */
  readonly error?: string;
}

/** Once can be luck. */
export const WANTED = 3;

export class Tally {
  #outs = 0;
  #best = 0;
  readonly #times: number[] = [];

  add(look: { readonly fired: boolean; readonly score: number; readonly took: number }): void {
    if (look.fired) this.#outs++;
    this.#best = Math.max(this.#best, look.score);
    this.#times.push(look.took);
  }

  get outs(): number {
    return this.#outs;
  }

  result(browser: string): Result {
    const sorted = this.#times.toSorted((a, b) => a - b);
    const took = sorted[Math.floor(sorted.length / 2)];
    const result = { outs: this.#outs, wanted: WANTED, browser };
    return took === undefined ? result : { ...result, reads: { best: this.#best, took } };
  }
}

// In this order: each one also says it is some of those that come after it.
const BROWSERS: readonly (readonly [string, RegExp])[] = [
  ['Edge', /Edg\w*\/(\d+)/],
  ['Opera', /OPR\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+)/],
];

/** The browser with its version, and the system: what explains a slow reading. Empty if unknown. */
export function nameBrowser(userAgent: string): string {
  // Android says it is Linux first.
  const system = /Android|iPhone|iPad|Windows|Mac|CrOS|Linux(?!; Android)/.exec(userAgent)?.[0];
  for (const [name, pattern] of BROWSERS) {
    const version = pattern.exec(userAgent)?.[1];
    if (version) return [`${name} ${version}`, system].filter(Boolean).join(', ');
  }
  return '';
}
