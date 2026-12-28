import { Sounds } from '../say/sound';
import type { WayName } from '../ways/way';

/** In milliseconds. All of it is kept in memory until it ends. */
const LONGEST = 30_000;

/** How long the browser has to get ready, in milliseconds. */
const LATE = 15_000;

/** First what phones and social networks take. */
const KINDS = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,opus',
  'video/webm',
];

/** Films what the call sees of the person, with the sound of how they leave. Neither the others nor the microphone. */
export class Film {
  /** All of it, once it ends. */
  readonly made: Promise<Blob>;
  readonly #track = new MediaStreamTrackGenerator({ kind: 'video' });
  readonly #writer = this.#track.writable.getWriter();
  readonly #canvas = new OffscreenCanvas(1, 1);
  readonly #sounds: Sounds;
  readonly #recorder: MediaRecorder;
  #hasPictures = false;

  static async start(): Promise<Film> {
    await Promise.race([
      // Until somebody asks, the browser does not get ready to film, and it loses what happens in the first seconds.
      VideoEncoder.isConfigSupported({ codec: 'avc1.42E01F', width: 1280, height: 720 }),
      new Promise((_, reject) => {
        setTimeout(() => {
          reject(new Error('The browser is not ready to film'));
        }, LATE);
      }),
    ]);
    return new Film();
  }

  private constructor() {
    let sound: MediaStream | undefined;
    this.#sounds = new Sounds((context) => {
      const out = context.createMediaStreamDestination();
      sound = out.stream;
      // Without it nothing comes out until they leave, and the film would put that sound at its very beginning.
      const silence = new ConstantSourceNode(context, { offset: 0 });
      silence.connect(out);
      silence.start();
      return out;
    });
    const kind = KINDS.find((kind) => MediaRecorder.isTypeSupported(kind));
    const tracks = [this.#track, ...(sound?.getTracks() ?? [])];
    const recorder = new MediaRecorder(new MediaStream(tracks), kind ? { mimeType: kind } : {});
    this.#recorder = recorder;
    this.made = new Promise((resolve, reject) => {
      const parts: Blob[] = [];
      recorder.ondataavailable = ({ data }) => parts.push(data);
      recorder.onstop = () => {
        this.#close();
        const film = new Blob(parts, { type: recorder.mimeType });
        // With the camera off there is nothing to see in it.
        if (this.#hasPictures && film.size > 0) resolve(film);
        else reject(new Error('It has no pictures'));
      };
      recorder.onerror = () => {
        reject(new Error('It cannot be filmed'));
      };
    });
    try {
      recorder.start();
    } catch (error) {
      // Nobody has this film, and the call would keep a track and a silence for each time that they try.
      this.#close();
      throw error;
    }
    setTimeout(() => {
      this.stop();
    }, LONGEST);
  }

  /** One picture of what the call sees. It never fails, because the call goes on without a film. */
  take(picture: VideoFrame): void {
    if (this.#recorder.state !== 'recording' || (this.#writer.desiredSize ?? 0) <= 0) return;
    try {
      const timestamp = performance.now() * 1000;
      const mine = new VideoFrame(this.#fit(picture), { timestamp });
      this.#writer.write(mine).catch(() => {
        mine.close();
      });
    } catch (error) {
      console.warn('The film lost a picture.', error);
    }
  }

  hear(way: WayName, leaving: boolean): void {
    this.#sounds.turn(way, leaving);
  }

  /** What was going to be heard belongs to something that is not seen anymore. */
  hush(): void {
    this.#sounds.hush();
  }

  stop(): void {
    if (this.#recorder.state !== 'inactive') this.#recorder.stop();
  }

  #close(): void {
    this.#track.stop();
    this.#sounds.close();
  }

  /**
   * With the size of the first one: the browser stops filming, without a word, when it changes. And with its pixels as
   * they are seen: how a camera is turned is kept once for the whole film, and the room that is painted is not turned.
   */
  #fit(picture: VideoFrame): CanvasImageSource {
    const { displayWidth: width, displayHeight: height } = picture;
    const { rotation = 0, flip = false, visibleRect: pixels } = picture;
    const isAsSeen = rotation === 0 && !flip && pixels?.width === width && pixels.height === height;
    const canvas = this.#canvas;
    if (!this.#hasPictures) Object.assign(canvas, { width, height });
    this.#hasPictures = true;
    if (isAsSeen && width === canvas.width && height === canvas.height) return picture;
    const pencil = canvas.getContext('2d');
    if (!pencil) return picture;
    const scale = Math.min(canvas.width / width, canvas.height / height);
    const [wide, high] = [width * scale, height * scale];
    pencil.clearRect(0, 0, canvas.width, canvas.height);
    pencil.drawImage(picture, (canvas.width - wide) / 2, (canvas.height - high) / 2, wide, high);
    return canvas;
  }
}
