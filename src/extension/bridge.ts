// Runs next to the page of the call, where the address of the extension can be known. It puts the panel in the page,
// and gives it the port of the camera.
import { AGAIN, HELLO, STOP, UNCOVERED, WIDTH, type Frame } from './messages';

const HOME = chrome.runtime.getURL('');

let panel: HTMLIFrameElement | undefined;
/** The call opened one here, and it goes through the extension. */
let isCameraHere = false;
/** Nothing covers it until something starts again. */
let isUncovered = false;
/** The button turned all on after this panel was opened, which can have read before that all was off. */
let isTurnedOn = false;

function openPanel(port?: MessagePort): void {
  // The one that was there has the engine of a camera that is not covered anymore.
  panel?.remove();
  isTurnedOn = false;
  const frame = document.createElement('iframe');
  panel = frame;
  frame.src = chrome.runtime.getURL('panel.html');
  frame.allow = 'autoplay';
  Object.assign(frame.style, {
    position: 'fixed',
    inset: '16px auto auto 16px',
    width: `${String(WIDTH)}px`,
    height: '0',
    border: '0',
    borderRadius: '16px',
    boxShadow: '0 8px 32px rgb(0 0 0 / 45%)',
    colorScheme: 'dark',
    zIndex: '2147483647',
  });
  frame.addEventListener('load', () => {
    if (port) frame.contentWindow?.postMessage(HELLO, HOME, [port]);
  });
  document.documentElement.append(frame);
}

window.addEventListener('message', ({ data, source, ports }: MessageEvent<unknown>) => {
  if (source === window && data === HELLO && ports[0]) {
    isCameraHere = true;
    isUncovered = false;
    openPanel(ports[0]);
  }
  if (source === window && data === UNCOVERED) {
    isUncovered = true;
    // Whoever hid it does not know that they are seen.
    if (panel) panel.hidden = false;
    panel?.contentWindow?.postMessage(UNCOVERED, HOME);
  }
  if (!panel?.contentWindow || source !== panel.contentWindow) return;
  const frame = data as Frame;
  if ('height' in frame) panel.style.height = `${String(frame.height)}px`;
  else panel.hidden = 'hide' in frame;
  if ('again' in frame) window.postMessage(AGAIN, location.origin);
  if ('failed' in frame || 'off' in frame) window.postMessage(STOP, location.origin);
  if ('off' in frame) {
    panel.remove();
    panel = undefined;
    // It was told to stop, and whoever presses the button now does not have to wait for it.
    isUncovered = true;
    if (frame.isEarly && isTurnedOn) showPanel();
  }
});

/** Shows the panel, if this is where the call has its camera. */
function showPanel(): boolean {
  // The page can have taken it away.
  if (panel?.isConnected) {
    panel.hidden = false;
    return true;
  }
  if (!isCameraHere) return false;
  openPanel();
  // That one says that there is no camera. If there is one that is on, another panel comes in its place. But if it was
  // the page that took the panel away, somebody can still be gone, and starting again would show them.
  if (isUncovered) window.postMessage(AGAIN, location.origin);
  return true;
}

/** The button of the extension, next to the address. */
chrome.runtime.onMessage.addListener((message, _, answer) => {
  const isSeen = panel?.isConnected === true && !panel.hidden;
  if (message === 'toggle' && panel && isSeen) {
    panel.hidden = true;
    answer(true);
  } else if (message === 'open') {
    openPanel();
  } else if (showPanel()) {
    isTurnedOn ||= message === 'show';
    answer(true);
  }
});
