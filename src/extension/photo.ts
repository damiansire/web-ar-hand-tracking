import type { Size } from '../room/size';

/**
 * The photos of the empty room, kept in this computer from one call to the next. There is one for each shape of the
 * picture: a photo is of no use for another one, and not every call asks the camera for the same.
 */
const keyOf = ({ width, height }: Size) => `photo ${(width / height).toFixed(1)}`;

export async function keepPhoto(photo: Blob, shape: Size): Promise<void> {
  const url = await new Promise<unknown>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('The photo cannot be read'));
    };
    reader.readAsDataURL(photo);
  });
  await chrome.storage.local.set({ [keyOf(shape)]: url });
}

/** All of them, and not only the one for this camera. */
export async function forgetPhotos(): Promise<void> {
  const kept = Object.keys(await chrome.storage.local.get());
  await chrome.storage.local.remove(kept.filter((key) => key.startsWith('photo ')));
}

/** Nothing when there is none, or when it cannot be read: then another one is taken. */
export async function savedPhoto(shape: Size): Promise<Blob | undefined> {
  const key = keyOf(shape);
  try {
    const { [key]: url } = await chrome.storage.local.get(key);
    return typeof url === 'string' ? await (await fetch(url)).blob() : undefined;
  } catch (error) {
    console.warn('The photo that was kept cannot be read.', error);
    return undefined;
  }
}
