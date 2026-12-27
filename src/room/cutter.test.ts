import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Cutter } from './cutter';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test.each([
  ['open', 120_000],
  ['keep', 15_000],
  ['cut', 15_000],
] as const)('does not wait for ever to %s, and leaves nothing open', async (ask, limit) => {
  const [terminate, close] = [vi.fn(), vi.fn()];
  const cutter = new Cutter({ postMessage: vi.fn(), terminate } as unknown as Worker);
  const picture = { close } as unknown as ImageBitmap;
  const failed = expect(cutter[ask](picture)).rejects.toThrow(`No answer to "${ask}"`);
  await vi.advanceTimersByTimeAsync(limit - 1);
  expect(terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await failed;
  expect(terminate).toHaveBeenCalledOnce();

  // The worker is gone, and nobody takes the next one either.
  await expect(cutter.cut(picture)).rejects.toThrow('No answer');
  expect(close).toHaveBeenCalledTimes(ask === 'open' ? 1 : 2);
});
