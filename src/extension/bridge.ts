// Runs next to the page of the call, where the address of the extension can be known. It puts the panel in the page,
// and gives it the port of the camera.
import { AGAIN, FAILED, HELLO, UNCOVERED, WIDTH, type Frame } from './messages';

const HOME = chrome.runtime.getURL('');

let panel: HTMLIFrameElement | undefined;
/** The call opened one here, and it goes through the extension. */
let isCameraHere = false;

function openPanel(port?: MessagePort): void {
  // The one that was there has the engine of a camera that is not covered anymore.
  panel?.remove();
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
    openPanel(ports[0]);
  }
  if (source === window && data === UNCOVERED && panel) {
    // Whoever hid it does not know that they are seen.
    panel.hidden = false;
    panel.contentWindow?.postMessage(UNCOVERED, HOME);
  }
  if (!panel || source !== panel.contentWindow) return;
  const frame = data as Frame;
  if ('height' in frame) panel.style.height = `${String(frame.height)}px`;
  else panel.hidden = 'hide' in frame;
  if ('again' in frame) window.postMessage(AGAIN, location.origin);
  if ('failed' in frame || 'off' in frame) window.postMessage(FAILED, location.origin);
  if ('off' in frame) {
    panel.remove();
    panel = undefined;
  }
});

chrome.runtime.onMessage.addListener((message, _, answer) => {
  // For the panel, which cannot know whether the page made it smaller.
  if (message === 'scale') answer(devicePixelRatio);
  // From here on, the button of the extension, next to the address.
  if (message === 'open') openPanel();
  if (message === 'again' && isCameraHere) {
    window.postMessage(AGAIN, location.origin);
    answer(true);
  }
  if (message !== 'toggle' || !panel) return;
  panel.hidden = !panel.hidden;
  answer(true);
});
