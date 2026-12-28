import { expect, test, vi } from 'vitest';
import type { CutAhead } from './ahead';
import { Leaving, type Moment } from './leaving';
import type { Cut } from './messages';
import type { Vanish } from './vanish';

const NOTHING = { held: 0, fired: false, wait: 300 };
const HOLDING = { held: 0.5, fired: false, wait: 100 };
const FIRED = { held: 1, fired: true, wait: 100 };

function setUp() {
  const over = new AbortController();
  const state = { gone: false, turned: false, stillAt: 0 };
  const told: Moment[] = [];
  const cut = { person: { close: vi.fn() }, room: { close: vi.fn() } };
  let arrive: () => void = () => undefined;
  const ahead = {
    start: vi.fn(),
    drop: vi.fn(),
    take: vi.fn(
      () =>
        new Promise<Cut>((resolve) => {
          arrive = () => {
            resolve(cut as unknown as Cut);
          };
        }),
    ),
  };
  const vanish = {
    get gone() {
      return state.gone;
    },
    turn: () => {
      state.gone = !state.gone;
    },
    busyFor: (now: number) => Math.max(0, state.stillAt - now),
  };
  const askForAnother = vi.fn(() => {
    over.abort();
  });
  const leaving = new Leaving(
    vanish as unknown as Vanish,
    ahead as unknown as CutAhead,
    {
      hasTurned: () => state.turned,
      askForAnother,
      tell: (moment) => told.push(moment),
      follow: () => undefined,
      turned: () => undefined,
    },
    over.signal,
  );
  const arriveCut = async () => {
    arrive();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { leaving, over, state, told, cut, ahead, askForAnother, arriveCut };
}

/** Until `turn` had time to go on, when nothing is waited for. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve));

test('the cut starts with the seal, and they leave when it arrives', async () => {
  const { leaving, state, told, ahead, arriveCut } = setUp();
  leaving.see(HOLDING);
  expect(ahead.start).toHaveBeenCalled();
  leaving.see(FIRED);
  expect(state.gone).toBe(false);
  await arriveCut();
  expect(state.gone).toBe(true);
  expect(told).toEqual(['holding', 'gone']);
});

test('letting go of the seal drops the cut', () => {
  const { leaving, told, ahead } = setUp();
  leaving.see(HOLDING);
  leaving.see(NOTHING);
  expect(ahead.drop).toHaveBeenCalled();
  expect(told).toEqual(['holding', 'looking']);
});

test('a seal that starts while the cut arrives does not bring them back', async () => {
  const { leaving, state, arriveCut } = setUp();
  leaving.see(FIRED);
  leaving.see(HOLDING);
  await arriveCut();
  leaving.see(FIRED);
  await arriveCut();
  expect(state.gone).toBe(true);
  // Only after the hands were seen down.
  leaving.see(NOTHING);
  leaving.see(FIRED);
  await arriveCut();
  expect(state.gone).toBe(false);
});

test('when the picture turns, who is gone is not shown until they do the seal', async () => {
  const { leaving, state, ahead, askForAnother, arriveCut } = setUp();
  leaving.see(FIRED);
  await arriveCut();
  state.turned = true;
  ahead.drop.mockClear();
  leaving.see(NOTHING);
  expect(askForAnother).not.toHaveBeenCalled();
  // A cut that started before the picture turned.
  expect(ahead.drop).toHaveBeenCalled();
  leaving.see(FIRED);
  expect(askForAnother).toHaveBeenCalled();
});

test('when the picture turns while the cut arrives, nobody vanishes', async () => {
  const { leaving, state, cut, askForAnother, arriveCut } = setUp();
  // Whoever is asked may take a while to end it.
  askForAnother.mockImplementation(() => undefined);
  leaving.see(FIRED);
  state.turned = true;
  await arriveCut();
  expect(askForAnother).toHaveBeenCalledOnce();
  expect(state.gone).toBe(false);
  expect(cut.person.close).toHaveBeenCalled();
});

test('asking twice to turn is asking once, and after the end it is nothing', async () => {
  const { leaving, over, state, ahead, arriveCut } = setUp();
  void leaving.turn();
  void leaving.turn();
  expect(ahead.take).toHaveBeenCalledOnce();
  await arriveCut();
  expect(state.gone).toBe(true);
  over.abort();
  await leaving.turn();
  expect(ahead.take).toHaveBeenCalledOnce();
});

test('turning before the last time ends waits for it, and then for a new cut', async () => {
  const { leaving, state, ahead, arriveCut } = setUp();
  state.stillAt = performance.now() + 80;
  leaving.see(HOLDING);
  ahead.drop.mockClear();
  leaving.see(FIRED);
  await aMoment();
  expect(ahead.drop).toHaveBeenCalled();
  expect(ahead.take).not.toHaveBeenCalled();
  await vi.waitFor(() => {
    expect(ahead.take).toHaveBeenCalledOnce();
  });
  expect(performance.now()).toBeGreaterThanOrEqual(state.stillAt);
  await arriveCut();
  expect(state.gone).toBe(true);
});

test('ending it while the last time is waited for ends it', async () => {
  const { leaving, over, state, ahead } = setUp();
  state.stillAt = performance.now() + 50;
  const turning = leaving.turn();
  over.abort();
  await turning;
  expect(ahead.take).not.toHaveBeenCalled();
  expect(state.gone).toBe(false);
});

test('what arrives after the end is thrown away', async () => {
  const { leaving, over, state, cut, ahead, arriveCut } = setUp();
  leaving.see(FIRED);
  over.abort();
  expect(ahead.drop).toHaveBeenCalled();
  await arriveCut();
  expect(state.gone).toBe(false);
  expect(cut.person.close).toHaveBeenCalled();
  expect(cut.room.close).toHaveBeenCalled();
});
