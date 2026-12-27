import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Asker, type Failed } from './asker';

type Question = { ask: 'open' } | { ask: 'add'; to: number };
type Answer = { answer: 'ready' } | { answer: 'sum'; sum: number };

/** A worker that answers what the test says, or nothing. */
function fakeWorker(reply: (question: Question) => Answer | Failed | undefined) {
  const terminate = vi.fn();
  const worker = {
    onmessage: undefined as ((event: { data: Answer | Failed }) => void) | undefined,
    terminate,
    postMessage(question: Question) {
      const data = reply(question);
      if (data) queueMicrotask(() => worker.onmessage?.({ data }));
    },
  };
  return { asker: new Asker<Question, Answer>(worker as unknown as Worker), worker, terminate };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('gives the answer of each question', async () => {
  const { asker, terminate } = fakeWorker((question) =>
    question.ask === 'open' ? { answer: 'ready' } : { answer: 'sum', sum: question.to + 1 },
  );
  await asker.ask({ ask: 'open' }, 'ready', 1_000);
  expect(await asker.ask({ ask: 'add', to: 2 }, 'sum', 1_000)).toEqual({ answer: 'sum', sum: 3 });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(terminate).not.toHaveBeenCalled();
});

test('says why it failed, and can be asked something else', async () => {
  const { asker, terminate } = fakeWorker((question) =>
    question.ask === 'open' ? { answer: 'ready' } : { answer: 'failed', reason: 'too much' },
  );
  await expect(asker.ask({ ask: 'add', to: 2 }, 'sum', 1_000)).rejects.toThrow('too much');
  await asker.ask({ ask: 'open' }, 'ready', 1_000);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(terminate).not.toHaveBeenCalled();
});

test('a question that cannot be sent fails, and the worker goes on', async () => {
  const { asker, worker, terminate } = fakeWorker(() => undefined);
  worker.postMessage = () => {
    throw new Error('already closed');
  };
  await expect(asker.ask({ ask: 'open' }, 'ready', 1_000)).rejects.toThrow('already closed');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(terminate).not.toHaveBeenCalled();
});

test('an answer that was waiting while the computer slept is not late', async () => {
  const wait = vi.spyOn(globalThis, 'setInterval');
  const { asker, worker } = fakeWorker(() => undefined);
  const opening = asker.ask({ ask: 'open' }, 'ready', 1_000);
  // On waking up, the timer that is late goes first, once, and the answer after it.
  const [late] = wait.mock.calls[0] ?? [];
  (late as () => void)();
  worker.onmessage?.({ data: { answer: 'ready' } });
  await expect(opening).resolves.toEqual({ answer: 'ready' });
});

test('the answer to something else is a failure', async () => {
  const { asker, terminate } = fakeWorker(() => ({ answer: 'ready' }));
  const adding = asker.ask({ ask: 'add', to: 2 }, 'sum', 1_000);
  await expect(adding).rejects.toThrow('"ready" to "add"');
  expect(terminate).toHaveBeenCalledOnce();
});

test('stops waiting for an answer that never comes, and not before its time', async () => {
  const { asker, terminate } = fakeWorker(() => undefined);
  const opening = expect(asker.ask({ ask: 'open' }, 'ready', 1_000)).rejects.toThrow(
    'No answer to "open" in 1000 ms',
  );
  await vi.advanceTimersByTimeAsync(999);
  expect(terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await opening;
  expect(terminate).toHaveBeenCalledOnce();
});

test('closing ends what was being waited for, and every question after it', async () => {
  const { asker, terminate } = fakeWorker(() => undefined);
  const opening = expect(asker.ask({ ask: 'open' }, 'ready', 1_000)).rejects.toThrow('closed');
  asker.close();
  await opening;
  expect(terminate).toHaveBeenCalledOnce();
  await expect(asker.ask({ ask: 'open' }, 'ready', 1_000)).rejects.toThrow('closed');
});
