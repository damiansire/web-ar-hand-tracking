/** The photo of the empty room, kept in this computer from one call to the next. */
const KEY = 'photo';

export async function keepPhoto(photo: Blob): Promise<void> {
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
  await chrome.storage.local.set({ [KEY]: url });
}

/** Nothing when there is none, or when it cannot be read: then another one is taken. */
export async function savedPhoto(): Promise<Blob | undefined> {
  try {
    const { [KEY]: url } = await chrome.storage.local.get(KEY);
    return typeof url === 'string' ? await (await fetch(url)).blob() : undefined;
  } catch (error) {
    console.warn('The photo that was kept cannot be read.', error);
    return undefined;
  }
}
