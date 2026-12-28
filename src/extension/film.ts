import { Sounds } from '../say/sound';
import type { WayName } from '../ways/way';

/** In milliseconds. All of it is kept in memory until it ends. */
const LONGEST = 30_000;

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
    // Until somebody asks, the browser does not get ready to film, and it loses what happens in the first seconds.
    await VideoEncoder.isConfigSupported({ codec: 'avc1.42E01F', width: 1280, height: 720 });
    return new Film();
  }

  private constructor() {
    let sound: MediaStream | undefined;
    this.#sounds = new Sounds((context) => {
      const out = context.createMediaStreamDestination();
      sound = out.stream;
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
        this.#track.stop();
        this.#sounds.close();
        resolve(new Blob(parts, { type: recorder.mimeType }));
      };
      recorder.onerror = () => {
        reject(new Error('It cannot be filmed'));
      };
    });
    recorder.start();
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

  stop(): void {
    if (this.#recorder.state !== 'inactive') this.#recorder.stop();
  }

  /** With the size of the first one: the browser stops filming, without a word, when it changes. */
  #fit(picture: VideoFrame): CanvasImageSource {
    const { displayWidth: width, displayHeight: height } = picture;
    const canvas = this.#canvas;
    if (!this.#hasPictures) Object.assign(canvas, { width, height });
    this.#hasPictures = true;
    if (width === canvas.width && height === canvas.height) return picture;
    const pencil = canvas.getContext('2d');
    if (!pencil) return picture;
    const scale = Math.min(canvas.width / width, canvas.height / height);
    const [wide, high] = [width * scale, height * scale];
    pencil.clearRect(0, 0, canvas.width, canvas.height);
    pencil.drawImage(picture, (canvas.width - wide) / 2, (canvas.height - high) / 2, wide, high);
    return canvas;
  }
}
