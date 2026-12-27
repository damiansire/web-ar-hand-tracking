import type { Size } from './size';

/**
 * What the camera sees now, quickly. It can be lost with the graphics, so it is only for one look. While they start
 * again it can be empty, and whoever looks at it has to notice.
 */
export async function glance(
  video: HTMLVideoElement,
  size: Size = sizeOf(video),
): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height });
  } catch {
    // Once the graphics have stopped, Chrome does not give any more in this way, even when they are back.
    return capture(video, size);
  }
}

/**
 * What the camera sees now, to keep. It is in memory, and not in the graphics card where the browser would put
 * it: when the graphics stop, all that is there is lost, and this is what hides whoever is gone.
 */
export function capture(video: HTMLVideoElement, size: Size = sizeOf(video)): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const pencil = canvas.getContext('2d', { willReadFrequently: true });
  if (!pencil) throw new Error('No canvas');
  pencil.drawImage(video, 0, 0, size.width, size.height);
  return createImageBitmap(canvas);
}

const sizeOf = ({ videoWidth, videoHeight }: HTMLVideoElement): Size => ({
  width: videoWidth,
  height: videoHeight,
});
