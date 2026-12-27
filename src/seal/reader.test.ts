import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SealReader } from './reader';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test.each([
  ['open', 120_000],
  ['read', 15_000],
] as const)('does not wait for ever to %s', async (ask, limit) => {
  const terminate = vi.fn();
  const reader = new SealReader({ postMessage: vi.fn(), terminate } as unknown as Worker);
  const asked = ask === 'open' ? reader.open() : reader.read({} as ImageBitmap);
  const failed = expect(asked).rejects.toThrow(`No answer to "${ask}"`);
  await vi.advanceTimersByTimeAsync(limit - 1);
  expect(terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await failed;
  expect(terminate).toHaveBeenCalledOnce();
});
