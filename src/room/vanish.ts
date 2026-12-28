import type { Cut } from './messages';
import type { Size } from './size';

/** How long each part takes, in milliseconds. */
export interface Times {
  /** From the camera to the cut, which is a little older. */
  readonly settle: number;
  /** When the person starts to go, and how long until there is nobody. */
  readonly hide: number;
  readonly fade: number;
  /**
   * Until nothing of the camera or of the person changes. Coming back is the same from here to the start, so
   * what has to be covered then is covered only if `hide` and `fade` are in the middle.
   */
  readonly whole: number;
}

/** Without a way of leaving, the person only fades. */
export const FADING: Times = { settle: 150, hide: 150, fade: 600, whole: 750 };

/** What is known when somebody turns. Without a cut there is still a room, but nobody knows where the person is. */
export type Seeing = Pick<Cut, 'room'> & Partial<Cut>;

/** What happens over the picture when somebody leaves and comes back, and what stays in their place. */
export interface Way {
  /** They can change each time that somebody turns. */
  readonly times: Times;
  /** The pictures can be used until the next time that somebody turns. */
  turn(leaving: boolean, seen: Seeing, now: number): void;
  moving(now: number): boolean;
  /** How far down the whole picture is, in heights of itself. */
  shake(now: number): number;
  paint(pencil: Pencil, size: Size, now: number): void;
}

export type Pencil = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** What is seen of each layer, from 0 to 1, over the picture of the camera. */
export interface Mix {
  /** The cut with its room, which looks like the camera but does not move. */
  readonly still: number;
  readonly person: number;
}

/** What is seen this long after the seal. Coming back is the same as leaving, from the end. */
export function mixAt(since: number, leaving: boolean, times: Times): Mix {
  const at = leaving ? since : times.whole - since;
  return { still: smooth(at / times.settle), person: 1 - smooth((at - times.hide) / times.fade) };
}

function smooth(part: number): number {
  const at = Math.min(1, Math.max(0, part));
  return at * at * (3 - 2 * at);
}

/** Paints how somebody leaves and comes back. While they are here, the camera is all there is to see. */
export class Vanish<Its extends Way = Way> {
  readonly #still = new OffscreenCanvas(1, 1);
  #way: Its | undefined;
  #next: Its | undefined;
  #times = FADING;
  #room: ImageBitmap;
  #cut: Cut | undefined;
  #gone = false;
  #since = -Infinity;

  /** Without a cut, what is seen of the room when they are gone is this photo as it is. */
  constructor(photo: ImageBitmap, way?: Its) {
    this.#room = photo;
    this.#way = this.#next = way;
  }

  /** The one of the last time that they turned. */
  get way(): Its | undefined {
    return this.#way;
  }

  /** From the next time that they leave: whoever is gone comes back in the way in which they left. */
  use(way: Its | undefined): void {
    this.#next = way;
  }

  /** From the moment they start to leave until the one when they start to come back. */
  get gone(): boolean {
    return this.#gone;
  }

  moving(now: number): boolean {
    return now - this.#since < this.#times.whole || (this.#way?.moving(now) ?? false);
  }

  /** Nobody is left to paint: the camera can be seen as it comes. */
  here(now: number): boolean {
    return !this.#gone && !this.moving(now);
  }

  /** Leaves, or comes back. Without a cut the whole picture changes at once, which works but is seen. */
  turn(cut: Cut | undefined, now: number): void {
    this.#forget();
    this.#gone = !this.#gone;
    if (this.#gone) this.#way = this.#next;
    this.#since = now;
    this.#cut = cut;
    this.#way?.turn(this.#gone, cut ?? { room: this.#room }, now);
    this.#times = this.#way?.times ?? FADING;
    if (!cut) return;
    const { width, height } = cut.room;
    this.#still.width = width;
    this.#still.height = height;
    const pencil = this.#still.getContext('2d');
    pencil?.drawImage(cut.room, 0, 0);
    pencil?.drawImage(cut.person, 0, 0);
  }

  paint(pencil: Pencil, camera: CanvasImageSource, size: Size, now: number): void {
    const { width, height } = size;
    const shake = this.#way?.shake(now) ?? 0;
    // A little larger while it moves, or the camera would be seen at the edges.
    const larger = 2 * Math.abs(shake);
    pencil.save();
    pencil.translate(-width * larger * 0.5, height * (shake - larger * 0.5));
    pencil.scale(1 + larger, 1 + larger);
    this.#paintPeople(pencil, camera, size, now);
    this.#way?.paint(pencil, size, now);
    pencil.restore();
  }

  #paintPeople(pencil: Pencil, camera: CanvasImageSource, size: Size, now: number): void {
    const { width, height } = size;
    const layer = (picture: CanvasImageSource, seen: number) => {
      if (seen === 0) return;
      pencil.globalAlpha = seen;
      pencil.drawImage(picture, 0, 0, width, height);
      pencil.globalAlpha = 1;
    };
    const since = now - this.#since;
    const { still, person } = mixAt(since, this.#gone, this.#times);
    if (!this.#cut) {
      layer(camera, 1);
      layer(this.#room, 1 - person);
      return;
    }
    if (still < 1) {
      layer(camera, 1);
      layer(this.#still, still);
      return;
    }
    if (this.#gone) {
      layer(this.#cut.room, 1);
    } else {
      // The light may have changed since they left, and this is when the room takes the one of now.
      layer(this.#room, 1);
      layer(this.#cut.room, smooth(since / this.#times.settle));
    }
    layer(this.#cut.person, person);
  }

  close(): void {
    this.#forget();
    this.#room.close();
  }

  /** The room of the last cut is what is being seen, so it stays until there is another. */
  #forget(): void {
    if (!this.#cut) return;
    this.#cut.person.close();
    this.#room.close();
    this.#room = this.#cut.room;
    this.#cut = undefined;
  }
}
