import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { watchSize } from './legible';
import { WIDTH } from './messages';

const sendMessage = vi.fn<() => Promise<unknown>>();
let isLegible: () => boolean;

beforeEach(() => {
  vi.useFakeTimers();
  sendMessage.mockResolvedValue(2);
  vi.stubGlobal('chrome', { tabs: { getCurrent: () => Promise.resolve({ id: 1 }), sendMessage } });
  resize(2);
  isLegible = watchSize();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function resize(scale: number, width = WIDTH): void {
  vi.stubGlobal('devicePixelRatio', scale);
  vi.stubGlobal('innerWidth', width);
}

async function settle(): Promise<boolean> {
  isLegible();
  await vi.advanceTimersByTimeAsync(300);
  return isLegible();
}

test('it can be read with the size that the extension gives it, once that is known', async () => {
  expect(isLegible()).toBe(false);
  expect(await settle()).toBe(true);
  resize(2, WIDTH - 1);
  expect(isLegible()).toBe(true);
});

test('it cannot when the page makes it narrow or small', async () => {
  await settle();
  resize(2, 60);
  expect(isLegible()).toBe(false);
  resize(0.6);
  expect(await settle()).toBe(false);
});

test('it can when the person changes the scale of the whole tab', async () => {
  await settle();
  resize(1);
  expect(isLegible()).toBe(false);
  sendMessage.mockResolvedValue(1);
  expect(await settle()).toBe(true);
});

test('it cannot when nobody knows the scale of the tab', async () => {
  sendMessage.mockRejectedValue(new Error('Nobody listens'));
  expect(await settle()).toBe(false);
});
