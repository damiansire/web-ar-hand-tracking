import type { TimedReading } from '../seal/messages';
import { fit } from '../seal/picture';
import type { SealReader } from '../seal/reader';
import { PACE, SealWatch, type Watched } from '../seal/rule';

export type Look = TimedReading & Watched;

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
      const { width, height } = fit(video.videoWidth, video.videoHeight);
      const picture = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height });
      const reading = await reader.read(picture);
      // It can change while the model thinks, which the types cannot know.
      if (signal.aborted as boolean) return;
      const seen = watch.see(reading.score, at);
      wait = seen.wait;
      onLook({ ...reading, ...seen });
    }
    await new Promise((resolve) => setTimeout(resolve, at + wait - performance.now()));
  }
}
