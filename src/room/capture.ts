import type { Size } from './size';

/** The camera in the page, one picture of it in the call, or a picture that is already apart. */
type Source = HTMLVideoElement | VideoFrame | ImageBitmap;

/**
 * What the camera sees now, quickly. Where it cannot be copied from memory it can be lost with the graphics, so it is
 * only for one look. While they start again it can be empty, and whoever looks at it has to notice.
 */
export async function glance(source: Source, size: Size = sizeOf(source)): Promise<ImageBitmap> {
  const copied = await copy(source, size);
  if (copied) return copied;
  try {
    return await createImageBitmap(source, { resizeWidth: size.width, resizeHeight: size.height });
  } catch {
    // Once the graphics have stopped, Chrome does not give any more in this way, even when they are back.
    return capture(source, size);
  }
}

/**
 * What the camera sees now, to keep. It is always in memory, and not in the graphics card where the browser could put
 * it: when the graphics stop, all that is there is lost, and this is what hides whoever is gone.
 */
export async function capture(source: Source, size: Size = sizeOf(source)): Promise<ImageBitmap> {
  const copied = await copy(source, size);
  if (copied) return copied;
  const canvas = new OffscreenCanvas(size.width, size.height);
  const pencil = canvas.getContext('2d', { willReadFrequently: true });
  if (!pencil) throw new Error('No canvas');
  pencil.drawImage(source, 0, 0, size.width, size.height);
  return createImageBitmap(canvas);
}

/**
 * From memory to memory, where the browser can. Every other way asks the graphics card for the picture. When it is busy
 * with a game or another call it takes so long to give it that the seal is not seen to be held.
 */
async function copy(source: Source, { width, height }: Size): Promise<ImageBitmap | undefined> {
  if (!('videoWidth' in source || 'displayWidth' in source)) return undefined;
  let frame: VideoFrame | undefined;
  try {
    frame = new VideoFrame(source);
    const { visibleRect, rotation, flip, format } = frame;
    // A phone can be held in any way, and only painting turns its pixels.
    if (rotation !== 0 || flip || !visibleRect) return undefined;
    // Chrome keeps the large pictures of a page in the graphics card in this way, and copying one stops the page until
    // the card answers.
    if ('videoWidth' in source && format === 'NV12') return undefined;
    const read: string[] = [];
    const how = {
      get format() {
        read.push('format');
        return 'RGBA' as const;
      },
    };
    const pixels = new Uint8ClampedArray(frame.allocationSize(how));
    // A browser that does not know that the format can be asked for does not read it, and gives the colours in another
    // order without a word.
    if (read.length === 0) return undefined;
    await frame.copyTo(pixels, how);
    // They can have another size than the one that is seen, which is the one that is asked for.
    return await createImageBitmap(new ImageData(pixels, visibleRect.width, visibleRect.height), {
      resizeWidth: width,
      resizeHeight: height,
    });
  } catch {
    // Not every browser has this, nor for every camera.
    return undefined;
  } finally {
    frame?.close();
  }
}

export function sizeOf(source: Source): Size {
  if ('videoWidth' in source) return { width: source.videoWidth, height: source.videoHeight };
  if ('displayWidth' in source) return { width: source.displayWidth, height: source.displayHeight };
  return { width: source.width, height: source.height };
}
