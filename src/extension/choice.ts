import { WAYS, type WayName } from '../ways/way';

/** How the person leaves, kept in this computer from one call to the next. */
const KEY = 'way';

export async function keepWay(way: WayName): Promise<void> {
  await chrome.storage.local.set({ [KEY]: way });
}

/** Nothing when they never chose, or when what they chose does not exist anymore. */
export async function savedWay(): Promise<WayName | undefined> {
  const { [KEY]: saved } = await chrome.storage.local.get(KEY);
  return WAYS.find((name) => name === saved);
}
