/** Every worker can say that it failed. The rest of its answers are its own. */
export interface Failed {
  readonly answer: 'failed';
  readonly reason: string;
}

/** In how many parts a wait is counted. */
const PARTS = 5;

/** Asks a worker one thing at a time. No question waits for ever, and all of them end when it closes. */
export class Asker<Question extends { readonly ask: string }, Answer extends { answer: string }> {
  readonly #worker: Worker;
  #cancel: ((why: Error) => void) | undefined;
  /** Why it stopped. The worker is gone, and nothing it is asked would ever be answered. */
  #stopped: Error | undefined;

  constructor(worker: Worker) {
    this.#worker = worker;
  }

  /**
   * `limit` is in milliseconds. What is in `give` cannot be used after this. When the wait runs out the worker
   * is gone: its late answer would be taken for the one of another question.
   */
  ask<Expected extends Answer['answer']>(
    question: Question,
    expected: Expected,
    limit: number,
    give: Transferable[] = [],
  ): Promise<Extract<Answer, { answer: Expected }>> {
    if (this.#stopped) return Promise.reject(this.#stopped);
    return new Promise((resolve, reject) => {
      // A computer that slept wakes up with only one part over, and the answer that was there is read before
      // the next one. With a single timer, waking up would be a failure.
      let left = PARTS;
      const timer = setInterval(() => {
        left--;
        if (left > 0) return;
        this.#stop(new Error(`No answer to "${question.ask}" in ${String(limit)} ms`));
      }, limit / PARTS);
      const over = () => {
        clearInterval(timer);
        this.#cancel = undefined;
      };
      this.#cancel = (why) => {
        over();
        reject(why);
      };
      this.#worker.onmessage = ({ data }: MessageEvent<Answer | Failed>) => {
        if (is(data, expected)) {
          over();
          resolve(data);
        } else if ('reason' in data) {
          // This question is answered, so the worker can go on with the next one.
          this.#cancel?.(new Error(data.reason));
        } else {
          this.#stop(new Error(`"${data.answer}" to "${question.ask}"`));
        }
      };
      this.#worker.onerror = (event) => {
        this.#stop(new Error(event.message || 'The worker did not load'));
      };
      try {
        this.#worker.postMessage(question, give);
      } catch (error) {
        // It did not take the question, for example because what is in `give` was already closed.
        over();
        throw error;
      }
    });
  }

  /** Whatever was being waited for fails. */
  close(): void {
    this.#stop(new Error('It was closed'));
  }

  #stop(why: Error): void {
    this.#stopped = why;
    this.#worker.terminate();
    this.#cancel?.(why);
  }
}

function is<Answer extends { answer: string }, Expected extends string>(
  data: Answer | Failed,
  expected: Expected,
): data is Extract<Answer, { answer: Expected }> {
  return data.answer === expected;
}
