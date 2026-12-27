/** How long each thing has to be so before a click counts, in milliseconds. Nobody reads a question faster. */
const LONG_ENOUGH = 500;

/** How often it is checked that the panel can be read, in milliseconds. */
const OFTEN = 100;

/** Why a click does not count: the panel may not be what the person sees, or there was no time to read it. */
export type Doubt = 'covered' | 'early';

/**
 * Tells whether a click on a button is from somebody who read what the panel asks. The page around the frame can make it
 * transparent, cut it, or put something over it, and then a click on what the person sees is a click here. Only the
 * browser knows it, and when it is not sure it says no. The page can also leave the frame in sight and move it under a
 * pointer that is about to press something else, also something else of the panel. So the pointer has to be on this
 * button, and not only on the panel.
 */
export class Attention {
  readonly #isLegible: () => boolean;
  #isVisible = false;
  readonly #seen = new Since();
  readonly #pointed = new Since();
  readonly #focused = new Since();
  #timer: ReturnType<typeof setInterval> | undefined;

  /** `isLegible` is for what the browser does not see: whether the panel has a size that can be read. */
  constructor(panel: HTMLElement, button: HTMLElement, isLegible: () => boolean) {
    this.#isLegible = isLegible;
    new IntersectionObserver(
      (entries) => {
        this.#isVisible = entries.at(-1)?.isVisible ?? false;
        this.#look();
      },
      // Almost all, because the frame has whole pixels and what is in it does not. The delay is the least that it takes.
      { threshold: 0.95, trackVisibility: true, delay: 100 },
    ).observe(panel);
    button.addEventListener('pointerenter', () => {
      this.#pointed.set(true);
    });
    button.addEventListener('pointerleave', ({ pointerType }) => {
      // A finger is only there while it touches: its first touch is the one that does not count.
      if (pointerType !== 'touch') this.#pointed.set(false);
    });
    button.addEventListener('focus', () => {
      this.#focused.set(true);
    });
    button.addEventListener('blur', () => {
      this.#focused.set(false);
    });
  }

  /** The panel asks something now: what was seen and pointed at until here was not this. */
  start(): void {
    this.stop();
    for (const since of [this.#seen, this.#pointed, this.#focused]) since.restart();
    this.#look();
    this.#timer = setInterval(() => {
      this.#look();
    }, OFTEN);
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  /** Nothing when there is no doubt. */
  doubt({ detail }: MouseEvent): Doubt | undefined {
    this.#look();
    if (!this.#seen.isSo) return 'covered';
    const isRead = this.#seen.isLongAgo() && this.#isMeant(detail);
    return isRead ? undefined : 'early';
  }

  #isMeant(clicks: number): boolean {
    if (clicks > 0) return this.#pointed.isLongAgo();
    // The keyboard needs the focus. Without it, who pressed is a program that reads the panel aloud or hears its orders.
    return !this.#focused.isSo || this.#focused.isLongAgo();
  }

  #look(): void {
    this.#seen.set(this.#isVisible && this.#isLegible());
  }
}

/** Since when something is so, without a break. */
class Since {
  #at: number | undefined;

  get isSo(): boolean {
    return this.#at !== undefined;
  }

  set(isSo: boolean): void {
    this.#at = isSo ? (this.#at ?? performance.now()) : undefined;
  }

  restart(): void {
    if (this.#at !== undefined) this.#at = performance.now();
  }

  isLongAgo(): boolean {
    return this.#at !== undefined && performance.now() - this.#at >= LONG_ENOUGH;
  }
}
