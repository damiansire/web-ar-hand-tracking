import type { Cut } from './messages';
import type { Size } from './size';

/** How long each part takes, in milliseconds. */
export const TIMES = {
  /** From the camera to the cut, which is a little older. */
  settle: 150,
  /** From the whole person to nobody. */
  fade: 600,
} as const;

const WHOLE = TIMES.settle + TIMES.fade;

/** What is seen of each layer, from 0 to 1, over the picture of the camera. */
export interface Mix {
  /** The cut with its room, which looks like the camera but does not move. */
  readonly still: number;
  readonly person: number;
}

/** What is seen this long after the seal. Coming back is the same as leaving, from the end. */
export function mixAt(since: number, leaving: boolean): Mix {
  const at = leaving ? since : WHOLE - since;
  return { still: smooth(at / TIMES.settle), person: 1 - smooth((at - TIMES.settle) / TIMES.fade) };
}

function smooth(part: number): number {
  const at = Math.min(1, Math.max(0, part));
  return at * at * (3 - 2 * at);
}

/** Paints how somebody leaves and comes back. While they are here, the camera is all there is to see. */
export class Vanish {
  readonly #still = new OffscreenCanvas(1, 1);
  #room: ImageBitmap;
  #cut: Cut | undefined;
  #gone = false;
  #since = -Infinity;

  /** Without a cut, what is seen of the room when they are gone is this photo as it is. */
  constructor(photo: ImageBitmap) {
    this.#room = photo;
  }

  /** From the moment they start to leave until the one when they start to come back. */
  get gone(): boolean {
    return this.#gone;
  }

  moving(now: number): boolean {
    return now - this.#since < WHOLE;
  }

  /** Nobody is left to paint: the camera can be seen as it comes. */
  here(now: number): boolean {
    return !this.#gone && !this.moving(now);
  }

  /** Leaves, or comes back. Without a cut the whole picture changes at once, which works but is seen. */
  turn(cut: Cut | undefined, now: number): void {
    this.#forget();
    this.#gone = !this.#gone;
    this.#since = now;
    this.#cut = cut;
    if (!cut) return;
    const { width, height } = cut.room;
    this.#still.width = width;
    this.#still.height = height;
    const pencil = this.#still.getContext('2d');
    pencil?.drawImage(cut.room, 0, 0);
    pencil?.drawImage(cut.person, 0, 0);
  }

  paint(
    pencil: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    camera: CanvasImageSource,
    { width, height }: Size,
    now: number,
  ): void {
    const layer = (picture: CanvasImageSource, seen: number) => {
      if (seen === 0) return;
      pencil.globalAlpha = seen;
      pencil.drawImage(picture, 0, 0, width, height);
      pencil.globalAlpha = 1;
    };
    const since = now - this.#since;
    const { still, person } = mixAt(since, this.#gone);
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
      layer(this.#cut.room, smooth(since / TIMES.settle));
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
