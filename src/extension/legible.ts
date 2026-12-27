import { WIDTH } from './messages';

/** The least that the panel can be, next to the rest of the tab, to be read as well as it. */
const LEAST = 0.9;

/** How long the rest of the tab can take to change its scale when the panel already did, in milliseconds. */
const SETTLED = 300;

/**
 * Tells whether the panel has the size that the extension gives it. The page around it can make it too narrow or too
 * small to be read, and for the browser all of it is still in sight. The scale of the tab is what the page cannot
 * change, and the script of the extension that is there knows it.
 */
export function watchSize(): () => boolean {
  let scale: number | undefined;
  /** Nothing while it is not known. */
  let tabScale: number | undefined;
  return () => {
    const now = devicePixelRatio;
    if (scale !== now) {
      const wait = scale === undefined ? 0 : SETTLED;
      scale = now;
      tabScale = undefined;
      setTimeout(() => {
        void askTab().then((answer) => {
          if (scale === now) tabScale = answer;
        });
      }, wait);
    }
    // One pixel less can be from rounding.
    return innerWidth >= WIDTH - 1 && tabScale !== undefined && now >= tabScale * LEAST;
  };
}

/** Nothing when the call is inside of a page where the extension is not. */
async function askTab(): Promise<number | undefined> {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id === undefined) return undefined;
    const answer = await chrome.tabs.sendMessage(tab.id, 'scale', { frameId: 0 });
    return typeof answer === 'number' ? answer : undefined;
  } catch {
    return undefined;
  }
}
