import type { Size } from './size';

/** The camera in the page, one picture of it in the call, or a picture that is already apart. */
type Source = HTMLVideoElement | VideoFrame | ImageBitmap;

/**
 * What the camera sees now, quickly. It can be lost with the graphics, so it is only for one look. While they start
 * again it can be empty, and whoever looks at it has to notice.
 */
export async function glance(source: Source, size: Size = sizeOf(source)): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(source, { resizeWidth: size.width, resizeHeight: size.height });
  } catch {
    // Once the graphics have stopped, Chrome does not give any more in this way, even when they are back.
    return capture(source, size);
  }
}

/**
 * What the camera sees now, to keep. It is in memory, and not in the graphics card where the browser would put
 * it: when the graphics stop, all that is there is lost, and this is what hides whoever is gone.
 */
export function capture(source: Source, size: Size = sizeOf(source)): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const pencil = canvas.getContext('2d', { willReadFrequently: true });
  if (!pencil) throw new Error('No canvas');
  pencil.drawImage(source, 0, 0, size.width, size.height);
  return createImageBitmap(canvas);
}

export function sizeOf(source: Source): Size {
  if ('videoWidth' in source) return { width: source.videoWidth, height: source.videoHeight };
  if ('displayWidth' in source) return { width: source.displayWidth, height: source.displayHeight };
  return { width: source.width, height: source.height };
}
