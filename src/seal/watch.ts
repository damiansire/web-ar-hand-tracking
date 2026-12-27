import type { SealReader } from './reader';
import { PACE, SealWatch, type Watched } from './rule';
import type { Reading } from './scores';

export type Look = Reading & Watched;

/** A picture of the camera, and when it was taken in milliseconds. */
export interface Glimpse {
  readonly picture: ImageBitmap;
  readonly at: number;
}

/**
 * Looks for the seal in what `glimpse` gives, until `signal` says to stop. A slow computer looks less often.
 * When there is nothing new to see, `glimpse` gives nothing: an old picture would count as a seal that is held.
 */
export async function watchSeal(
  glimpse: () => Promise<Glimpse | undefined>,
  reader: Pick<SealReader, 'read'>,
  signal: AbortSignal,
  onLook: (look: Look) => void,
): Promise<void> {
  const watch = new SealWatch();
  while (!signal.aborted) {
    let next = performance.now() + PACE.nothing;
    const seen = await glimpse();
    // It can change while something is waited for, which the types cannot know.
    if (signal.aborted as boolean) {
      seen?.picture.close();
      return;
    }
    if (seen) {
      const reading = await reader.read(seen.picture);
      if (signal.aborted as boolean) return;
      next = seen.at + PACE.nothing;
      // An empty picture is not one without hands: the same seal would count twice.
      if (reading) {
        const watched = watch.see(reading.score, seen.at);
        next = seen.at + watched.wait;
        onLook({ ...reading, ...watched });
      }
    }
    await new Promise((resolve) => setTimeout(resolve, next - performance.now()));
  }
}
