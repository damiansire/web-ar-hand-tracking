/**
 * Fires once when nothing has happened for `limitMs`. Every `kick()` starts the wait
 * again, so there is no limit on how long the whole thing takes: a slow download that
 * keeps moving never trips it, and a dead one always does.
 */
export class StallWatchdog {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private done = false;

  constructor(
    private readonly limitMs: number,
    private readonly onStall: () => void,
  ) {}

  /** Starts the wait, or starts it over because there was progress. */
  kick(): void {
    if (this.done) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.done = true;
      this.onStall();
    }, this.limitMs);
  }

  stop(): void {
    this.done = true;
    if (this.timer !== null) clearTimeout(this.timer);
  }
}
