import { hasSameShape, type Size } from '../room/size';

/** Of the empty room, as it is kept in this computer from one call to the next. */
interface Kept extends Size {
  readonly url: string;
}

const KEY = 'photo';

/** The newest first. */
async function readKept(): Promise<Kept[]> {
  const { [KEY]: kept } = await chrome.storage.local.get(KEY);
  return Array.isArray(kept) ? (kept as Kept[]) : [];
}

/** In the place of the ones whose cameras can use this one: a call can ask for a picture of another shape. */
export async function keepPhoto(photo: Blob, { width, height }: Size): Promise<void> {
  const url = await toUrl(photo);
  const others = (await readKept()).filter((one) => !hasSameShape(one, { width, height }));
  for (const kept = [{ url, width, height }, ...others]; ; kept.pop()) {
    try {
      await chrome.storage.local.set({ [KEY]: kept });
      return;
    } catch (error) {
      // There is no room for all of them. The oldest one is of the least use.
      if (kept.length === 1) throw error;
    }
  }
}

/** Nothing when there is none for this camera, or when it cannot be read: then another one is taken. */
export async function savedPhoto(camera: Size): Promise<Blob | undefined> {
  try {
    const photo = (await readKept()).find((one) => hasSameShape(camera, one));
    return photo && (await (await fetch(photo.url)).blob());
  } catch (error) {
    console.warn('The photo that was kept cannot be read.', error);
    return undefined;
  }
}

/** All of them, and not only the one for this camera. */
export async function forgetPhotos(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

function toUrl(photo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('The photo cannot be read'));
    };
    reader.readAsDataURL(photo);
  });
}
