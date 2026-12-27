import { glance } from '../room/capture';
import { fit } from '../seal/picture';
import type { SealReader } from '../seal/reader';
import { PACE, SealWatch, type Watched } from '../seal/rule';
import type { Reading } from '../seal/scores';

export type Look = Reading & Watched;

/** Looks for the seal in the video until `signal` says to stop. A slow computer looks less often. */
export async function watchVideo(
  video: HTMLVideoElement,
  reader: SealReader,
  signal: AbortSignal,
  onLook: (look: Look) => void,
): Promise<void> {
  const watch = new SealWatch();
  while (!signal.aborted) {
    const at = performance.now();
    let wait: number = PACE.nothing;
    // A hidden tab may get no new pictures, and the last one would count as a seal that is held.
    if (!document.hidden && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const picture = await glance(video, fit(video.videoWidth, video.videoHeight));
      const reading = await reader.read(picture);
      // It can change while the model thinks, which the types cannot know.
      if (signal.aborted as boolean) return;
      // An empty picture is not one without hands: the same seal would count twice.
      if (reading) {
        const seen = watch.see(reading.score, at);
        wait = seen.wait;
        onLook({ ...reading, ...seen });
      }
    }
    await new Promise((resolve) => setTimeout(resolve, at + wait - performance.now()));
  }
}
