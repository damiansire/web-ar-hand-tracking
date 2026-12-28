import { afterEach, beforeEach, expect, test, vi } from 'vitest';

/** What the extension did, and how the browser tells it that its button was pressed. */
let [sent, opened, badges]: [unknown[], string[], string[]] = [[], [], []];
let press: (tab: { id?: number }) => void;
let pressKeys: (command: string, tab?: { id?: number }) => void;
/** What the pages of the extension were told. */
let told: unknown[];
let kept: Record<string, unknown>;
/** What each message to the page is answered. */
let answer: (message: unknown) => Promise<unknown>;

beforeEach(async () => {
  [sent, opened, badges, told, kept] = [[], [], [], [], {}];
  answer = () => Promise.resolve(true);
  let change = () => {};
  vi.stubGlobal('chrome', {
    runtime: {
      onStartup: { addListener: vi.fn() },
      // As when no panel is open.
      sendMessage: (message: unknown) => {
        told.push(message);
        return Promise.reject(new Error('Nobody listens'));
      },
    },
    commands: {
      onCommand: { addListener: (listener: typeof pressKeys) => (pressKeys = listener) },
    },
    action: {
      onClicked: { addListener: (listener: typeof press) => (press = listener) },
      setBadgeText: ({ text }: { text: string }) => Promise.resolve(badges.push(text)),
      setTitle: () => Promise.resolve(),
    },
    tabs: {
      create: ({ url }: { url: string }) => Promise.resolve(opened.push(url)),
      sendMessage: (_: number, message: unknown) => {
        sent.push(message);
        return answer(message);
      },
    },
    storage: {
      local: {
        get: () => Promise.resolve({ ...kept }),
        set: (items: object) => {
          Object.assign(kept, items);
          change();
          return Promise.resolve();
        },
        setAccessLevel: () => Promise.resolve(),
      },
      onChanged: { addListener: (listener: () => void) => (change = listener) },
    },
  });
  vi.resetModules();
  await import('./background');
  await vi.waitFor(() => {
    expect(badges).toEqual(['']);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('the button shows the panel or hides it, and opens one where there is none', async () => {
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(sent).toEqual(['toggle']);
  });
  answer = () => Promise.resolve(undefined);
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(sent).toEqual(['toggle', 'toggle', 'open']);
  });
  expect(opened).toEqual([]);
});

test('the keys tell the panel of that tab, and nothing to the page of the call', () => {
  pressKeys('turn', { id: 7 });
  expect(told).toEqual([{ turnIn: 7 }]);
  expect([sent, opened]).toEqual([[], []]);
});

test('keys that are held down count once, and nobody comes back without wanting to', () => {
  const now = vi.spyOn(Date, 'now');
  const press = (at: number) => {
    now.mockReturnValue(at);
    pressKeys('turn', { id: 7 });
  };
  // The first repeat takes longer, and some people make it take two seconds.
  press(0);
  for (let at = 2000; at <= 5000; at += 33) press(at);
  expect(told).toHaveLength(1);
  press(8000);
  expect(told).toHaveLength(2);
  // In another tab it is another press.
  now.mockReturnValue(8100);
  pressKeys('turn', { id: 9 });
  expect(told.at(-1)).toEqual({ turnIn: 9 });
});

test('where there is no call, it opens the page where the seal can be tried', async () => {
  answer = () => Promise.reject(new Error('Nobody listens'));
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(opened).toHaveLength(1);
  });
});

test('where there is no call, turning it on does not open a page', async () => {
  await chrome.storage.local.set({ off: true });
  answer = () => Promise.reject(new Error('Nobody listens'));
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(sent).toEqual(['show']);
  });
  expect(kept).toEqual({ off: false });
  // The next press does.
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(opened).toHaveLength(1);
  });
  expect(sent).toEqual(['show', 'toggle']);
});

test('when it cannot be turned on, it does not open a page in the middle of a call', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await chrome.storage.local.set({ off: true });
  chrome.storage.local.set = () => Promise.reject(new Error('No room'));
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(warn).toHaveBeenCalled();
  });
  expect([sent, opened]).toEqual([[], []]);
});

test('it says that all is off, and the button turns it on', async () => {
  await chrome.storage.local.set({ off: true });
  await vi.waitFor(() => {
    expect(badges.at(-1)).toBe('OFF');
  });
  press({ id: 1 });
  await vi.waitFor(() => {
    expect(sent).toEqual(['show']);
  });
  expect(kept).toEqual({ off: false });
  await vi.waitFor(() => {
    expect(badges.at(-1)).toBe('');
  });
});
