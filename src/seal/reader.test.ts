import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Answer, Question } from './messages';
import { SealReader } from './reader';

const READING = { score: 0.9, hands: { x: 0.5, y: 0.5, size: 0.2 }, took: 20 };
const picture = {} as ImageBitmap;

/** A worker that answers what the test says, or nothing. */
function fakeWorker(reply: (question: Question) => Answer | undefined) {
  const terminate = vi.fn();
  const worker = {
    onmessage: undefined as ((event: { data: Answer }) => void) | undefined,
    terminate,
    postMessage(question: Question) {
      const data = reply(question);
      if (data) queueMicrotask(() => worker.onmessage?.({ data }));
    },
  };
  return { worker: worker as unknown as Worker, terminate };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('opens and reads', async () => {
  const { worker } = fakeWorker(({ ask }) =>
    ask === 'open' ? { answer: 'ready' } : { answer: 'reading', reading: READING },
  );
  const reader = new SealReader(worker);
  await reader.open();
  expect(await reader.read(picture)).toEqual(READING);
});

test('says why it could not open, and leaves no worker behind', async () => {
  const { worker, terminate } = fakeWorker(() => ({ answer: 'failed', reason: 'no model' }));
  await expect(new SealReader(worker).open()).rejects.toThrow('no model');
  expect(terminate).toHaveBeenCalledOnce();
});

test('stops waiting for a reading that never comes', async () => {
  const { worker, terminate } = fakeWorker(({ ask }) =>
    ask === 'open' ? { answer: 'ready' } : undefined,
  );
  const reader = new SealReader(worker);
  await reader.open();
  const reading = expect(reader.read(picture)).rejects.toThrow('No answer to "read"');
  await vi.advanceTimersByTimeAsync(5_000);
  await reading;
  expect(terminate).toHaveBeenCalledOnce();
});

test('closing ends the reading that was going on', async () => {
  const { worker } = fakeWorker(({ ask }) => (ask === 'open' ? { answer: 'ready' } : undefined));
  const reader = new SealReader(worker);
  await reader.open();
  const reading = expect(reader.read(picture)).rejects.toThrow('closed');
  reader.close();
  await reading;
});

test('stops waiting for a model that never arrives', async () => {
  const { worker, terminate } = fakeWorker(() => undefined);
  const opening = expect(new SealReader(worker).open()).rejects.toThrow('No answer to "open"');
  await vi.advanceTimersByTimeAsync(120_000);
  await opening;
  expect(terminate).toHaveBeenCalledOnce();
});

test('closing ends the download of the model', async () => {
  const { worker, terminate } = fakeWorker(() => undefined);
  const reader = new SealReader(worker);
  const opening = expect(reader.open()).rejects.toThrow('closed');
  reader.close();
  await opening;
  expect(terminate).toHaveBeenCalledOnce();
});

test('a reader that was closed fails at once, instead of waiting for nobody', async () => {
  const { worker } = fakeWorker(({ ask }) => (ask === 'open' ? { answer: 'ready' } : undefined));
  const reader = new SealReader(worker);
  await reader.open();
  reader.close();
  await expect(reader.read(picture)).rejects.toThrow('closed');
});
