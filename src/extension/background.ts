import { pickLanguage } from '../say/language';
import { isOff, turnOff } from './off';
import { TEXTS } from './texts';

/** Where anybody can try the seal in front of their own camera, without a call. */
const TRY = 'https://damiansire.github.io/web-ar-hand-tracking/';

const texts = TEXTS[pickLanguage(navigator.languages)];

/** Seen without opening anything: before a serious meeting, it has to be known that it is off. */
async function showWhetherOff(): Promise<void> {
  const off = await isOff();
  await chrome.action.setBadgeText({ text: off ? 'OFF' : '' });
  await chrome.action.setTitle({ title: off ? texts.isOff : texts.name });
}

/** The button of the extension shows the panel, or hides it. If all was off, it turns it on. */
async function press(tab: number): Promise<void> {
  const wasOff = await isOff();
  if (wasOff) await turnOff(false);
  // The call can be in a page inside another one, and only where it is there is a panel, or a camera.
  const isThere = await chrome.tabs.sendMessage(tab, wasOff ? 'again' : 'toggle');
  if (!isThere) await chrome.tabs.sendMessage(tab, 'open', { frameId: 0 });
}

chrome.action.onClicked.addListener(({ id }) => {
  if (id === undefined) return;
  press(id).catch(() => {
    // Nobody listens where there is no call.
    void chrome.tabs.create({ url: TRY });
  });
});

// The browser forgets what the button showed when it closes.
chrome.runtime.onStartup.addListener(() => void showWhetherOff());
chrome.storage.onChanged.addListener(() => void showWhetherOff());
void showWhetherOff();

// The photo of the room is for the panel. The script that is inside of the page of the call has no use for it.
void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
