import type { Answer, Question, TimedReading } from './messages';

/** How long to wait, in milliseconds. Opening downloads the model, so it depends on the connection. */
const LIMIT = { open: 120_000, read: 5_000 };

type Got = Exclude<Answer, { answer: 'failed' }>;

/** Reads the seal in a worker, so that the page does not stop while the model thinks. */
export class SealReader {
  readonly #worker: Worker;
  #cancel: ((why: Error) => void) | undefined;
  /** Why it stopped. The worker is gone, and nothing it is asked would ever be answered. */
  #stopped: Error | undefined;

  constructor(
    worker = new Worker(new URL('./seal.worker.ts', import.meta.url), { type: 'module' }),
  ) {
    this.#worker = worker;
  }

  /** Downloads the model. Closing the reader ends the download too. */
  async open(): Promise<void> {
    await this.#ask({ ask: 'open' }, LIMIT.open);
  }

  /** Takes the picture: it cannot be used after this. Wait for one reading before asking for another. */
  async read(picture: ImageBitmap): Promise<TimedReading> {
    const got = await this.#ask({ ask: 'read', picture }, LIMIT.read, [picture]);
    if (got.answer !== 'reading') throw new Error('The worker answered something else');
    return got.reading;
  }

  /** Whatever was being waited for fails. */
  close(): void {
    this.#stop(new Error('The reader was closed'));
  }

  #stop(why: Error): void {
    this.#stopped = why;
    this.#worker.terminate();
    this.#cancel?.(why);
  }

  /** After any failure the worker is gone: a late answer would be taken for the one of another picture. */
  #ask(question: Question, limit: number, give: Transferable[] = []): Promise<Got> {
    if (this.#stopped) return Promise.reject(this.#stopped);
    return new Promise<Got>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#stop(new Error(`No answer to "${question.ask}" in ${String(limit)} ms`));
      }, limit);
      this.#cancel = (why) => {
        clearTimeout(timer);
        this.#cancel = undefined;
        reject(why);
      };
      this.#worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.answer === 'failed') {
          this.#stop(new Error(data.reason));
          return;
        }
        clearTimeout(timer);
        this.#cancel = undefined;
        resolve(data);
      };
      this.#worker.onerror = (event) => {
        this.#stop(new Error(event.message || 'The worker did not load'));
      };
      this.#worker.postMessage(question, give);
    });
  }
}
