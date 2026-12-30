import { Film } from './film';
import { AGAIN, HELLO, STOP, UNCOVERED, type Answer, type Order, type Picture } from './messages';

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
  /** The ones that the call has as they are. They are not held, because a camera goes off when the call forgets it. */
  readonly #bare: WeakRef<MediaStreamTrack>[] = [];
  /** The newest one waits until the call stops those. */
  #isWaiting = false;
  #film: Film | undefined;
  /** What was filmed when nobody was there to get it. */
  #kept: Answer | undefined;

  constructor() {
    window.addEventListener('message', ({ data, source }: MessageEvent<unknown>) => {
      if (source !== window) return;
      if (data === STOP) this.#drop();
      if (data === AGAIN) this.#startAgain();
    });
  }

  /** Another camera goes through here. Whoever was gone stays gone in it. */
  add(camera: MediaStreamTrack): void {
    this.#newest = camera;
    // Nobody can be gone while the call sees them in another one.
    this.#isWaiting = this.#isSeen();
    if (this.#port || this.#isWaiting) return;
    const { port1, port2 } = new MessageChannel();
    this.#port = port1;
    port1.onmessage = ({ data }: MessageEvent<Order>) => {
      if (this.#port === port1) this.#obey(data);
    };
    window.postMessage(HELLO, location.origin, [port2]);
  }

  #isSeen(): boolean {
    return this.#bare.some((bare) => bare.deref()?.readyState === 'live');
  }

  #startAgain(): void {
    this.#drop();
    const camera = [this.#newest, this.#camera].find((camera) => camera?.readyState === 'live');
    if (camera) this.add(camera);
  }

  /** Takes a picture of a camera and gives what the call sees. */
  through(frame: VideoFrame, camera: MediaStreamTrack): VideoFrame {
    try {
      if (this.#isWaiting && camera === this.#newest && !this.#isSeen()) this.add(camera);
      const isQuiet = performance.now() - this.#last > QUIET;
      if (camera === this.#newest || isQuiet || this.#camera?.readyState !== 'live') {
        this.#camera = camera;
      }
      if (this.#camera === camera) this.#look(frame);
      // From Chrome 161 on, all the copies of a picture have the time of the first one for the connection of the call, which
      // sends nothing that is not newer: whoever joined while nothing moved saw nothing. One that also changes something else,
      // as how long it lasts, is a picture of its own.
      const seen = this.#cover
        ? new VideoFrame(this.#cover, { timestamp: frame.timestamp, duration: 0 })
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

  /** The call sees this camera, which does not go through here, so nobody is gone anymore. */
  lose(camera: MediaStreamTrack): void {
    this.#bare.push(new WeakRef(camera));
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
    // Until it is read, which can also never end.
    this.#isBlind = true;
    const copy = frame.clone();
    const port = this.#port;
    void read(copy)
      .then((picture) => {
        // The engine that asked for it can be gone, and the next one did not say anything yet.
        if (this.#port !== port) return;
        this.#silence = 0;
        this.#isBlind = false;
        this.#say(picture, [picture.data]);
      })
      .catch((error: unknown) => {
        // The next one may be readable. If none is, nobody can come back, and it ends as with an engine that stopped.
        if (this.#port === port) this.#isAsked = true;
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
      if (this.#kept) this.#giveFilm(this.#kept);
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
    if (order.say === 'hush') {
      this.#film?.hush();
      return;
    }
    const before = this.#cover;
    this.#cover =
      order.say === 'cover'
        ? new VideoFrame(order.data, { ...order.init, transfer: [order.data] })
        : undefined;
    before?.close();
  }

  async #makeFilm(): Promise<void> {
    const port = this.#port;
    let film: Film | undefined;
    try {
      film = await Film.start();
      // It stopped, or it was turned off, before it started.
      if (this.#port !== port) {
        film.made.catch(() => undefined);
        film.stop();
        return;
      }
      this.#film = film;
      this.#say({ say: 'filming' });
      const made = await film.made;
      this.#giveFilm({
        say: 'film',
        film: { data: await made.arrayBuffer(), type: made.type },
      });
    } catch (error) {
      console.warn('Nothing was filmed.', error);
      if (this.#port === port) this.#say({ say: 'film' });
    }
    if (this.#film === film) this.#film = undefined;
  }

  /**
   * If the engine stopped, it is for the one that comes after it. Until that one says something it can still go away
   * without having heard anything, as when all is off.
   */
  #giveFilm(answer: Answer): void {
    const isHeard = this.#port !== undefined && this.#silence !== undefined;
    this.#kept = isHeard ? undefined : answer;
    if (isHeard) this.#say(answer);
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
  const { displayWidth, displayHeight, rotation = 0, flip = false } = frame;
  // The size is the one after turning it, and what is asked for is the one before.
  const isOnItsSide = rotation % 180 !== 0;
  return {
    say: 'picture',
    data,
    init: {
      format,
      layout,
      codedWidth: width,
      codedHeight: height,
      displayWidth: isOnItsSide ? displayHeight : displayWidth,
      displayHeight: isOnItsSide ? displayWidth : displayHeight,
      rotation,
      flip,
      timestamp: frame.timestamp,
      ...(frame.format && { colorSpace: frame.colorSpace.toJSON() }),
    },
  };
}
