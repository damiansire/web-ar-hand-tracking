import { Asker } from '../worker/asker';
import type { Answer, Cut, Question } from './messages';

/** How long to wait, in milliseconds. Opening downloads the model, so it depends on the connection. */
const LIMIT = { open: 120_000, keep: 15_000, cut: 15_000 };

/** Cuts the person out of a picture, in a worker, with the photo of the empty room. */
export class Cutter {
  readonly #asker: Asker<Question, Answer>;

  constructor(
    worker = new Worker(new URL('./cut.worker.ts', import.meta.url), { type: 'module' }),
  ) {
    this.#asker = new Asker(worker);
  }

  /** Downloads the model. Closing the cutter ends the download too. */
  async open(): Promise<void> {
    await this.#asker.ask({ ask: 'open' }, 'ready', LIMIT.open);
  }

  /** Takes the photo: it cannot be used after this. */
  async keep(photo: ImageBitmap): Promise<void> {
    try {
      await this.#asker.ask({ ask: 'keep', photo }, 'kept', LIMIT.keep, [photo]);
    } finally {
      // It is still here when there is no worker to take it.
      photo.close();
    }
  }

  /** Takes the picture: it cannot be used after this. Wait for one cut before asking for another. */
  async cut(picture: ImageBitmap): Promise<Cut> {
    try {
      return (await this.#asker.ask({ ask: 'cut', picture }, 'cut', LIMIT.cut, [picture])).cut;
    } finally {
      picture.close();
    }
  }

  /** Whatever was being waited for fails. */
  close(): void {
    this.#asker.close();
  }
}
