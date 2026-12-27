import { expect, test, vi } from 'vitest';
import { CutAhead } from './ahead';
import type { Cut } from './messages';

const picture = {} as ImageBitmap;

function fakeCut() {
  const close = vi.fn();
  const part = { close } as unknown as ImageBitmap;
  return { cut: { person: part, room: part } satisfies Cut, close };
}

/** A cutter whose cuts end when the test says. */
function fakeCutter() {
  const asked: { resolve: (cut: Cut) => void; reject: (why: Error) => void }[] = [];
  const cut = () =>
    new Promise<Cut>((resolve, reject) => {
      asked.push({ resolve, reject });
    });
  return { asked, ahead: new CutAhead({ cut }, () => Promise.resolve(picture)) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

test('cuts once while the seal is held, and again for the next seal', async () => {
  const { asked, ahead } = fakeCutter();
  const { cut } = fakeCut();
  ahead.start();
  ahead.start();
  await settle();
  expect(asked).toHaveLength(1);
  asked[0]?.resolve(cut);
  expect(await ahead.take(1_000)).toBe(cut);
  ahead.start();
  await settle();
  expect(asked).toHaveLength(2);
});

test('a cut that nobody wants is thrown away, and the next one waits for it', async () => {
  const { asked, ahead } = fakeCutter();
  const { cut, close } = fakeCut();
  ahead.start();
  await settle();
  ahead.drop();
  ahead.start();
  await settle();
  expect(asked).toHaveLength(1);
  asked[0]?.resolve(cut);
  await settle();
  expect(close).toHaveBeenCalledTimes(2);
  expect(asked).toHaveLength(2);
});

test('the cutter is not free until what was dropped is over', async () => {
  const { asked, ahead } = fakeCutter();
  const free = vi.fn();
  ahead.start();
  await settle();
  ahead.drop();
  void ahead.free().then(free);
  await settle();
  expect(free).not.toHaveBeenCalled();
  asked[0]?.resolve(fakeCut().cut);
  await settle();
  expect(free).toHaveBeenCalledOnce();
});

test('a cut that nobody wanted before its turn is not made', async () => {
  const { asked, ahead } = fakeCutter();
  for (let time = 0; time < 3; time++) {
    ahead.start();
    await settle();
    ahead.drop();
  }
  const wanted = fakeCut().cut;
  const taken = ahead.take(1_000);
  asked[0]?.resolve(fakeCut().cut);
  await settle();
  asked[1]?.resolve(wanted);
  expect(await taken).toBe(wanted);
});

test('a cut that is thrown away while it is waited for is not given', async () => {
  const { asked, ahead } = fakeCutter();
  const { cut, close } = fakeCut();
  const taken = ahead.take(1_000);
  await settle();
  ahead.drop();
  asked[0]?.resolve(cut);
  expect(await taken).toBeUndefined();
  expect(close).toHaveBeenCalledTimes(2);
});

test('without a cut they leave anyway: it failed, and somebody can find out why', async () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  const { asked, ahead } = fakeCutter();
  ahead.start();
  await settle();
  asked[0]?.reject(new Error('no memory'));
  expect(await ahead.take(1_000)).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(expect.any(String), new Error('no memory'));
});

test('without a cut they leave anyway: it is late, and is thrown away when it comes', async () => {
  const { asked, ahead } = fakeCutter();
  const { cut, close } = fakeCut();
  expect(await ahead.take(10)).toBeUndefined();
  asked[0]?.resolve(cut);
  await settle();
  expect(close).toHaveBeenCalledTimes(2);
});
