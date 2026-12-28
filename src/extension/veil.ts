import { Film } from './film';
import { AGAIN, FAILED, HELLO, UNCOVERED, type Answer, type Order, type Picture } from './messages';

/**
 * How long the engine can say nothing, or see nothing, in milliseconds. It says that it is alive much more often than
 * this, also while it waits for its own workers, and says goodbye when it gives up. So this is for when it could not:
 * Chrome tells nobody that who had the other port is not there anymore.
 */
const SILENCE = 20_000;

/** What counts at most between two pictures: a computer that slept did not give the engine time to answer. */
const STEP = 500;

/** After this long without a picture of one camera, in milliseconds, another one is looked at. */
const QUIET = 2_000;

/** Covers the camera in the page of the call, with what the engine paints. It lives as long as the page. */
export class Veil {
  #port: MessagePort | undefined;
  #cover: VideoFrame | undefined;
  /** The engine wants to see the next picture. */
  #isAsked = false;
  /** Nothing until the engine says something: on a slow computer it can start late. */
  #silence: number | undefined;
  /** No picture of the camera could be read since it asked for one. That it is alive is of no use then. */
  #isBlind = false;
  #last = 0;
  /** The call can have more than one at the same time, and all of them show the same. */
  #newest: MediaStreamTrack | undefined;
  /** The one that the engine sees: the newest, if it gives pictures. */
  #camera: MediaStreamTrack | undefined;
  #film: Film | undefined;

  constructor() {
    window.addEventListener('message', ({ data, source }: MessageEvent<unknown>) => {
      if (source !== window) return;
      if (data === FAILED) this.#drop();
      if (data === AGAIN) this.#startAgain();
    });
  }

  /** Another camera goes through here. Whoever was gone stays gone in it. */
  add(camera: MediaStreamTrack): void {
    this.#newest = camera;
    if (this.#port) return;
    const { port1, port2 } = new MessageChannel();
    this.#port = port1;
    port1.onmessage = ({ data }: MessageEvent<Order>) => {
      if (this.#port === port1) this.#obey(data);
    };
    window.postMessage(HELLO, location.origin, [port2]);
  }

  #startAgain(): void {
    this.#drop();
    const camera = [this.#newest, this.#camera].find((camera) => camera?.readyState === 'live');
    if (camera) this.add(camera);
  }

  /** Takes a picture of a camera and gives what the call sees. */
  through(frame: VideoFrame, camera: MediaStreamTrack): VideoFrame {
    try {
      const isQuiet = performance.now() - this.#last > QUIET;
      if (camera === this.#newest || isQuiet || this.#camera?.readyState !== 'live') {
        this.#camera = camera;
      }
      if (this.#camera === camera) this.#look(frame);
      const seen = this.#cover
        ? new VideoFrame(this.#cover, { timestamp: frame.timestamp })
        : frame;
      if (this.#camera === camera) this.#film?.take(seen);
      if (seen !== frame) frame.close();
      return seen;
    } catch (error) {
      console.warn('The cover was lost.', error);
      this.#drop();
      return frame;
    }
  }

  /** The call sees a camera that does not go through here, so nobody is gone anymore. */
  lose(): void {
    this.#drop();
  }

  #look(frame: VideoFrame): void {
    const now = performance.now();
    if (this.#silence !== undefined) this.#silence += Math.min(STEP, now - this.#last);
    this.#last = now;
    // Also when nothing covers the camera: the panel may already say that they are gone.
    if (this.#silence !== undefined && this.#silence > SILENCE) {
      console.warn('The engine was of no use for too long.');
      this.#drop();
    }
    if (!this.#isAsked) return;
    this.#isAsked = false;
    const copy = frame.clone();
    void read(copy)
      .then((picture) => {
        if (this.#isBlind) this.#silence = 0;
        this.#isBlind = false;
        this.#say(picture, [picture.data]);
      })
      .catch((error: unknown) => {
        // The next one may be readable. If none is, nobody can come back, and it ends as with an engine that stopped.
        this.#isAsked = this.#isBlind = !!this.#port;
        console.warn('A picture of the camera could not be read.', error);
      })
      .finally(() => {
        copy.close();
      });
  }

  #obey(order: Order): void {
    if (order.say === 'alive' && this.#isBlind) return;
    this.#silence = 0;
    if (order.say === 'alive') return;
    if (order.say === 'look') {
      this.#isAsked = true;
      return;
    }
    if (order.say === 'bye') {
      this.#drop();
      return;
    }
    if (order.say === 'film') {
      if (order.isOn) void this.#makeFilm();
      else this.#film?.stop();
      return;
    }
    if (order.say === 'loud') {
      this.#film?.hear(order.way, order.leaving);
      return;
    }
    const before = this.#cover;
    this.#cover =
      order.say === 'cover'
        ? new VideoFrame(order.data, { ...order.init, transfer: [order.data] })
        : undefined;
    before?.close();
  }

  /** If the engine stops, what was filmed is for the panel that comes after it. */
  async #makeFilm(): Promise<void> {
    try {
      this.#film = await Film.start();
      this.#say({ say: 'filming' });
      const film = await this.#film.made;
      const data = await film.arrayBuffer();
      this.#say({ say: 'film', film: { data, type: film.type } }, [data]);
    } catch (error) {
      console.warn('Nothing was filmed.', error);
      this.#say({ say: 'film' });
    }
    this.#film = undefined;
  }

  #say(answer: Answer, give: Transferable[] = []): void {
    this.#port?.postMessage(answer, give);
  }

  /** The call has its camera as it is, and the next one that opens starts again. */
  #drop(): void {
    if (!this.#port) return;
    // Who thinks that they are gone has to know that they are not, also when the engine cannot tell them.
    this.#say({ say: 'bye' });
    window.postMessage(UNCOVERED, location.origin);
    this.#port.close();
    this.#port = undefined;
    this.#isAsked = this.#isBlind = false;
    this.#silence = undefined;
    this.#film?.stop();
    this.#cover?.close();
    this.#cover = undefined;
  }
}

async function read(frame: VideoFrame): Promise<Picture> {
  // A picture that is only in the graphics card has no format, and then it is asked for.
  const format = frame.format ?? 'RGBA';
  const how = frame.format ? {} : { format: 'RGBA' as const };
  const data = new ArrayBuffer(frame.allocationSize(how));
  const layout = await frame.copyTo(data, how);
  const { width, height } = frame.visibleRect ?? {
    width: frame.codedWidth,
    height: frame.codedHeight,
  };
  return {
    say: 'picture',
    data,
    init: {
      format,
      layout,
      codedWidth: width,
      codedHeight: height,
      displayWidth: frame.displayWidth,
      displayHeight: frame.displayHeight,
      timestamp: frame.timestamp,
      ...(frame.format && { colorSpace: frame.colorSpace.toJSON() }),
    },
  };
}
