import { pickLanguage } from '../say/language';
import type { Turn } from './messages';
import { isOff, turnOff } from './off';
import { TEXTS } from './texts';

/** Where anybody can try the seal in front of their own camera, without a call. */
const TRY = 'https://damiansire.github.io/web-ar-hand-tracking/';

const texts = TEXTS[pickLanguage(navigator.languages)];

/** Seen without opening anything: before a serious meeting, it has to be known that it is off. */
async function showWhetherOff(): Promise<void> {
  const off = await isOff();
  await chrome.action.setBadgeText({ text: off ? texts.off : '' });
  await chrome.action.setTitle({ title: off ? texts.isOff : texts.name });
}

/** The button of the extension shows the panel, or hides it. If all was off, it turns it on. */
async function press(tab: number): Promise<void> {
  const wasOff = await isOff();
  if (wasOff) await turnOff(false);
  try {
    // The call can be in a page inside another one, and only where it is there is a panel, or a camera.
    const isThere = await chrome.tabs.sendMessage(tab, wasOff ? 'show' : 'toggle');
    if (!isThere) await chrome.tabs.sendMessage(tab, 'open', { frameId: 0 });
  } catch {
    // Nobody listens where there is no call. Whoever turns it on there asked for that, and not for a page.
    if (!wasOff) await chrome.tabs.create({ url: TRY });
  }
}

chrome.action.onClicked.addListener(({ id }) => {
  if (id === undefined) return;
  press(id).catch((error: unknown) => {
    console.warn('The button did nothing.', error);
  });
});

/**
 * Keys that are held down are pressed again and again, and each one would bring them back. In milliseconds: somebody can
 * have asked their system to wait more than a second before the first time.
 */
const SAME_PRESS = 2500;
let lastPress = -Infinity;
let lastTab: number | undefined;

// To the panel and not to the page of the call, which could leave or come back for them.
chrome.commands.onCommand.addListener((_, tab) => {
  const now = Date.now();
  // Pressed by mistake in another tab, it does not count for this one.
  const isHeld = tab?.id === lastTab && now - lastPress < SAME_PRESS;
  [lastPress, lastTab] = [now, tab?.id];
  if (isHeld) return;
  const turn: Turn = { turnIn: tab?.id };
  // Nobody listens when no panel is open.
  chrome.runtime.sendMessage(turn).catch(() => undefined);
});

// The browser forgets what the button showed when it closes.
chrome.runtime.onStartup.addListener(() => void showWhetherOff());
chrome.storage.onChanged.addListener(() => void showWhetherOff());
void showWhetherOff();

// The photo of the room is for the panel. The script that is inside of the page of the call has no use for it.
// Before Chrome 140 this cannot be asked, and that is why the manifest does not let an older one in.
void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
