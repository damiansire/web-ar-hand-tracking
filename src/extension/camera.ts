import type { WayName } from '../ways/way';
import type { Answer, Order } from './messages';

/**
 * How often the page of the call hears that the engine is there, in milliseconds. The seal, the cut and the painting
 * have a limit each, and one after another they can be later than what the page waits.
 */
const PULSE = 5_000;

/** What the page of the call tells without being asked for a picture. */
interface Listener {
  /** The call does not show anymore what covers the camera. */
  readonly lose: () => void;
  readonly filming: () => void;
  /** Nothing, when it could not be filmed. */
  readonly filmed: (film: Blob | undefined) => void;
}

/** The camera of the call, as the engine sees it: one picture each time that somebody asks. */
export class Camera {
  readonly #port: MessagePort;
  readonly #pulse: ReturnType<typeof setInterval>;
  /** All of them get the next picture. */
  #waiting: ((frame: VideoFrame) => void)[] = [];

  constructor(port: MessagePort, { lose, filming, filmed }: Listener) {
    this.#port = port;
    this.#pulse = setInterval(() => {
      this.#send({ say: 'alive' });
    }, PULSE);
    port.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.say === 'bye') {
        lose();
        return;
      }
      if (data.say === 'filming') {
        filming();
        return;
      }
      if (data.say === 'film') {
        filmed(data.film && new Blob([data.film.data], { type: data.film.type }));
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

  film(isOn: boolean): void {
    this.#send({ say: 'film', isOn });
  }

  /** For the film: in the call nobody hears it. */
  hear(way: WayName, leaving: boolean): void {
    this.#send({ say: 'loud', way, leaving });
  }

  /** It was cut off in the middle. */
  hush(): void {
    this.#send({ say: 'hush' });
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
