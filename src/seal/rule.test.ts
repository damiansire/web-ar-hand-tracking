import { expect, test } from 'vitest';
import { PACE, RULE, SealWatch } from './rule';

/** Returns the moments when the seal fired, with ten readings per second. */
function fires(scores: readonly number[], every = 100): number[] {
  const watch = new SealWatch();
  return scores.flatMap((score, i) => (watch.see(score, i * every).fired ? [i * every] : []));
}
const times = (count: number, score: number) => Array.from({ length: count }, () => score);

/** The same, but looking when the watch says, as the page does. `score` is what there is to see at a moment. */
function firesAtItsPace(score: (at: number) => number, until: number): number[] {
  const watch = new SealWatch();
  const moments: number[] = [];
  for (let at = 0; at <= until;) {
    const { fired, wait } = watch.see(score(at), at);
    if (fired) moments.push(at);
    at += wait;
  }
  return moments;
}

test('fires once, after one second held', () => {
  expect(fires([0, ...times(30, 0.9)])).toEqual([1100]);
});

test('does not fire when it is let go before the second', () => {
  expect(fires([...times(10, 0.9), ...times(20, 0)])).toEqual([]);
});

test('needs a good score to start and a lower one to go on', () => {
  expect(fires(times(30, RULE.enter - 0.1))).toEqual([]);
  expect(fires([RULE.enter, ...times(12, RULE.stay)])).toEqual([1000]);
});

test('forgives a short miss, not a long one', () => {
  expect(fires([...times(5, 0.9), 0, 0, ...times(5, 0.9)])).toEqual([1000]);
  expect(fires([...times(5, 0.9), 0, 0, 0, 0, ...times(5, 0.9)])).toEqual([]);
});

test('a miss is not forgiven only because nobody looked until the seal was back', () => {
  const watch = new SealWatch();
  watch.see(0.9, 0);
  watch.see(0, 100);
  expect(watch.see(0.9, 100 + RULE.grace).held).toBe(0);
});

test('a slow computer has nothing to be forgiven', () => {
  expect(fires(times(5, 0.9), 400)).toEqual([1200]);
});

test('a miss is not the moment to fire', () => {
  const watch = new SealWatch();
  for (let at = 0; at < 1000; at += 100) watch.see(0.9, at);
  expect(watch.see(0, 1000).fired).toBe(false);
  expect(watch.see(0.9, 1100).fired).toBe(true);
});

test('asks for the hands down before the next one', () => {
  const held = times(12, 0.9);
  expect(fires([...held, ...held])).toHaveLength(1);
  expect(fires([...held, ...times(4, 0), ...held])).toHaveLength(2);
});

test('at its own pace, sees the hands go down between two seals', () => {
  // Up for 1.5 seconds and down for 0.4, again and again.
  const seals = firesAtItsPace((at) => (at % 1900 < 1500 ? 0.9 : 0), 1900 * 5 - 1);
  expect(seals).toHaveLength(5);
});

test('at its own pace, does not add up seals that were let go', () => {
  // Up for 0.6 seconds and down for 0.4, again and again.
  expect(firesAtItsPace((at) => (at % 1000 < 600 ? 0.9 : 0), 20_000)).toEqual([]);
});

test('does not count the time when nobody was looking', () => {
  const watch = new SealWatch();
  watch.see(0.9, 0);
  expect(watch.see(0.9, 60_000).held).toBe(0);
});

test.each([
  ['the same score', []],
  ['a score that only keeps a seal going', [0.25]],
  ['many of those', times(5, 0.25)],
  ['one miss', [0.9, 0]],
  ['one miss at once', [0]],
])('one seal does not fire twice when nobody looked in the middle: %s', (_, first) => {
  const watch = new SealWatch();
  for (let at = 0; at <= 1000; at += 100) watch.see(0.9, at);
  const after = [...first, ...times(20, 0.9)];
  expect(after.map((score, i) => watch.see(score, 5000 + i * 100).fired)).not.toContain(true);
});

test.each([80, 110, 130, 300, 900])(
  'one bad reading does not make a seal that is still held fire twice, at %i ms per reading',
  (took) => {
    for (let miss = 0; miss < 60; miss++) {
      const watch = new SealWatch();
      let fired = 0;
      for (let look = 0, at = 0; look < 60; look++) {
        const seen = watch.see(look === miss ? 0 : 0.9, at);
        if (seen.fired) fired++;
        at += Math.max(seen.wait, took);
      }
      expect(fired).toBe(1);
    }
  },
);

test('after nobody looked, it also counts once the hands go down', () => {
  const watch = new SealWatch();
  for (let at = 0; at <= 1000; at += 100) watch.see(0.9, at);
  const after = [...times(5, 0), ...times(11, 0.9)];
  expect(after.filter((score, i) => watch.see(score, 5000 + i * 100).fired)).toHaveLength(1);
});

test('looks often from the first sign of a seal until it is over', () => {
  const watch = new SealWatch();
  expect(watch.see(0, 0).wait).toBe(PACE.nothing);
  expect(watch.see(0.25, 300).wait).toBe(PACE.something);
  expect(watch.see(0.9, 400).wait).toBe(PACE.something);
  expect(watch.see(0, 500).wait).toBe(PACE.something);
  expect(watch.see(0, 700).wait).toBe(PACE.something);
  expect(watch.see(0, 800).wait).toBe(PACE.nothing);
});

test('says how much of the hold is done', () => {
  const watch = new SealWatch();
  watch.see(0.9, 0);
  expect(watch.see(0.9, 500).held).toBe(0.5);
});
