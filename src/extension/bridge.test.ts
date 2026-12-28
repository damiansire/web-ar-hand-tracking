import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AGAIN, HELLO, STOP, UNCOVERED } from './messages';

class Panel {
  readonly style = {};
  readonly contentWindow = { postMessage: vi.fn() };
  readonly addEventListener = vi.fn();
  hidden = false;
  isConnected = true;

  remove(): void {
    this.isConnected = false;
  }
}

/** Every panel that was in the page, and what the page of the call was told. */
let [panels, told]: [Panel[], unknown[]] = [[], []];
let hear: (event: { data: unknown; source: unknown; ports: unknown[] }) => void;
let button: (message: string, sender: unknown, answer: (isThere: boolean) => void) => void;

const fromCall = (data: unknown, ports: unknown[] = []) => {
  hear({ data, source: window, ports });
};
const fromPanel = (data: unknown) => {
  hear({ data, source: panels.at(-1)?.contentWindow, ports: [] });
};
const press = (message: string) => {
  const answer = vi.fn();
  button(message, undefined, answer);
  return answer.mock.calls.length > 0;
};
const inPage = () => panels.filter(({ isConnected }) => isConnected);

beforeEach(async () => {
  [panels, told] = [[], []];
  vi.stubGlobal('location', { origin: '' });
  vi.stubGlobal('window', {
    postMessage: (message: unknown) => told.push(message),
    addEventListener: (_: string, listener: typeof hear) => (hear = listener),
  });
  vi.stubGlobal('document', {
    createElement: () => new Panel(),
    documentElement: { append: (panel: Panel) => panels.push(panel) },
  });
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (file: string) => file,
      onMessage: { addListener: (listener: typeof button) => (button = listener) },
    },
  });
  vi.resetModules();
  await import('./bridge');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('without a camera there is no panel to show', () => {
  expect(press('toggle')).toBe(false);
  expect(panels).toEqual([]);
});

test('turning it on starts again also right after it was off, when the page did not answer yet', () => {
  fromCall(HELLO, [{}]);
  fromPanel({ off: true, isEarly: true });
  expect(inPage()).toEqual([]);
  expect(press('show')).toBe(true);
  expect(inPage()).toHaveLength(1);
  expect(told).toEqual([STOP, AGAIN]);
});

test('a panel that goes away because it was off comes back if it was turned on in the meantime', () => {
  fromCall(HELLO, [{}]);
  press('show');
  // Whoever is impatient presses again, and does not see that they hide it.
  press('toggle');
  press('toggle');
  expect(told).toEqual([]);
  fromPanel({ off: true, isEarly: true });
  expect(inPage()).toHaveLength(1);
  expect(told).toEqual([STOP, AGAIN]);
  // Only once: this one was opened after that.
  fromPanel({ off: true, isEarly: true });
  expect(inPage()).toEqual([]);
});

test('a panel where all is turned off goes away, also after the button turned it on', () => {
  fromCall(HELLO, [{}]);
  press('show');
  fromPanel({ off: true, isEarly: false });
  expect(inPage()).toEqual([]);
  expect(told).toEqual([STOP]);
});

test('when the page takes the panel away, who may be gone is not shown until the camera is', () => {
  fromCall(HELLO, [{}]);
  panels.at(-1)?.remove();
  press('toggle');
  expect(told).toEqual([]);
  panels.at(-1)?.remove();
  fromCall(UNCOVERED);
  press('toggle');
  expect(told).toEqual([AGAIN]);
});
