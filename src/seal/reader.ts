import { Asker } from '../worker/asker';
import type { Answer, Question } from './messages';
import type { Reading } from './scores';

/**
 * How long to wait, in milliseconds. Opening downloads the model, so it depends on the connection. A reading
 * takes a tenth of a second, but the graphics of a computer can stop for several seconds and then go on.
 */
const LIMIT = { open: 120_000, read: 15_000 };

/** Reads the seal in a worker, so that the page does not stop while the model thinks. */
export class SealReader {
  readonly #asker: Asker<Question, Answer>;

  constructor(
    worker = new Worker(new URL('./seal.worker.ts', import.meta.url), { type: 'module' }),
  ) {
    this.#asker = new Asker(worker);
  }

  /** Downloads the model. Closing the reader ends the download too. */
  async open(): Promise<void> {
    await this.#asker.ask({ ask: 'open' }, 'ready', LIMIT.open);
  }

  /**
   * Takes the picture: it cannot be used after this. Wait for one reading before asking for another. There is
   * none when the picture was empty.
   */
  async read(picture: ImageBitmap): Promise<Reading | undefined> {
    const got = await this.#asker.ask({ ask: 'read', picture }, 'reading', LIMIT.read, [picture]);
    return got.reading;
  }

  /** Whatever was being waited for fails. */
  close(): void {
    this.#asker.close();
  }
}
