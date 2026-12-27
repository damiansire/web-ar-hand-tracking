import { expect, test, vi } from 'vitest';
import type { Glimpse } from './watch';
import { watchSeal } from './watch';

test('a picture that arrives after the end is not read', async () => {
  const over = new AbortController();
  const read = vi.fn();
  const close = vi.fn();
  let arrive: (seen: Glimpse) => void = () => undefined;
  const watching = watchSeal(
    () =>
      new Promise((resolve) => {
        arrive = resolve;
      }),
    { read },
    over.signal,
    () => undefined,
  );
  over.abort();
  arrive({ picture: { close } as unknown as ImageBitmap, at: 0 });
  await watching;
  expect(close).toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});
