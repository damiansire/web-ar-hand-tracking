import type { Answer, Order } from './messages';

/**
 * How often the page of the call hears that the engine is there, in milliseconds. The seal, the cut and the painting
 * have a limit each, and one after another they can be later than what the page waits.
 */
const PULSE = 5_000;

/** The camera of the call, as the engine sees it: one picture each time that somebody asks. */
export class Camera {
  readonly #port: MessagePort;
  readonly #pulse: ReturnType<typeof setInterval>;
  /** All of them get the next picture. */
  #waiting: ((frame: VideoFrame) => void)[] = [];

  /** `lose` is for when the call does not show anymore what covers the camera. */
  constructor(port: MessagePort, lose: () => void) {
    this.#port = port;
    this.#pulse = setInterval(() => {
      this.#send({ say: 'alive' });
    }, PULSE);
    port.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.say === 'bye') {
        lose();
        return;
      }
      const frame = new VideoFrame(data.data, { ...data.init, transfer: [data.data] });
      const waiting = this.#waiting;
      this.#waiting = [];
      for (const give of waiting) give(frame.clone());
      frame.close();
    };
  }

  /** Whoever asks has to close it. While the camera is off, it waits. */
  next(): Promise<VideoFrame> {
    return new Promise((resolve) => {
      this.#waiting.push(resolve);
      if (this.#waiting.length === 1) this.#send({ say: 'look' });
    });
  }

  /** The call sees this from now on, and not the camera. */
  cover(data: ArrayBuffer, init: VideoFrameBufferInit): void {
    this.#send({ say: 'cover', data, init }, [data]);
  }

  uncover(): void {
    this.#send({ say: 'uncover' });
  }

  /** The call has its camera as it is, and nobody asks for it anymore. */
  close(): void {
    clearInterval(this.#pulse);
    this.#send({ say: 'bye' });
    this.#port.close();
  }

  #send(order: Order, give: Transferable[] = []): void {
    this.#port.postMessage(order, give);
  }
}
