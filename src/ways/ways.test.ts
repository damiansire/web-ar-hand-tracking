import { beforeEach, expect, test, vi } from 'vitest';
import type { LoudWay } from './way';
import { Ways } from './ways';

/** Which ones have the graphics card now, from the oldest to the newest. */
let alive: string[] = [];
/** The ones that take long to be ready, until this is called. */
let finish: (() => void) | undefined;

const { fake } = vi.hoisted(() => ({
  fake: { make: (name: string): object => ({ name }) },
}));
vi.mock('./log-and-smoke', () => ({ LogAndSmoke: fakeWay('smoke') }));
vi.mock('./crows', () => ({ Crows: fakeWay('crows') }));
vi.mock('./spiral', () => ({ Spiral: fakeWay('spiral') }));

function fakeWay(name: string) {
  return function () {
    return fake.make(name);
  };
}

beforeEach(() => {
  alive = [];
  finish = undefined;
  fake.make = (name) => {
    alive.push(name);
    return {
      name,
      open: (signal: AbortSignal) =>
        name === 'spiral'
          ? new Promise<void>((resolve, reject) => {
              finish = resolve;
              signal.addEventListener('abort', () => {
                reject(new Error('Nobody wants it anymore'));
              });
            })
          : // As the crows, which do not look at the signal.
            new Promise<void>((resolve) => setTimeout(resolve)),
      close: () => {
        const at = alive.lastIndexOf(name);
        if (at >= 0) alive.splice(at, 1);
      },
    };
  };
});

test('only the ones that are used stay open', async () => {
  const ways = new Ways({});
  const smoke = (await ways.open('smoke')) as LoudWay;
  // They are gone in the smoke, and chose another for the next time.
  await ways.open('crows', [smoke]);
  expect(alive).toEqual(['smoke', 'crows']);
  const again = ways.open('smoke', [smoke]);
  // At once: the next one may need its place.
  expect(alive).toEqual(['smoke']);
  expect(await again).toBe(smoke);
  ways.close();
  expect(alive).toEqual([]);
});

test('the one that was getting ready is closed when another is chosen', async () => {
  const ways = new Ways({});
  const spiral = ways.open('spiral');
  const crows = ways.open('crows');
  expect(alive).toEqual(['crows']);
  const smoke = ways.open('smoke');
  expect(alive).toEqual(['smoke']);
  // Whoever waited for them gets none, and not one that is closed.
  expect(await Promise.all([spiral, crows])).toEqual([undefined, undefined]);
  // It can be chosen again, and then it is another one.
  const again = ways.open('spiral', [(await smoke) as LoudWay]);
  finish?.();
  expect((await again)?.name).toBe('spiral');
  expect(alive).toEqual(['smoke', 'spiral']);
});

test('nothing is opened after the end', async () => {
  const ways = new Ways({});
  ways.close();
  expect(await ways.open('smoke')).toBeUndefined();
  expect(alive).toEqual([]);
});
