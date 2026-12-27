import { expect, test } from 'vitest';
import { FALL, placeLog, poseAt, REST } from './log';

const desk = [
  { x: 0.7, y: 0.2 },
  { x: 0.9, y: 0.6 },
  { x: 1.1, y: 0.98 },
];

test('it stands where the person was, and goes on below the picture as they did', () => {
  const { foot, tall } = placeLog(desk);
  expect(foot.x).toBeCloseTo(0.9);
  expect(foot.y).toBeGreaterThan(1);
  expect(tall).toBeLessThan(0.98 - 0.2);
});

test('it stands on the floor under somebody who is seen whole', () => {
  const { foot } = placeLog([
    { x: 0.9, y: 0.3 },
    { x: 0.9, y: 0.85 },
  ]);
  expect(foot.y).toBe(0.85);
});

test('it is a log also when what was seen of them is very small or very large', () => {
  for (const top of [0, 0.95]) {
    const { tall } = placeLog([
      { x: 0.9, y: top },
      { x: 0.9, y: 1 },
    ]);
    expect(tall).toBeGreaterThan(0.2);
    expect(tall).toBeLessThan(0.8);
  }
});

test('it starts to fall inside of the cloud, also when somebody is far away', () => {
  for (const [top, bottom] of [
    [0.1, 0.98],
    [0.4, 0.98],
    [0.5, 0.85],
    [0.55, 0.85],
  ] as const) {
    const log = placeLog([
      { x: 0.9, y: top },
      { x: 0.9, y: bottom },
    ]);
    const { lift = 0 } = poseAt(log, FALL.from) ?? {};
    // The cloud goes at least this much higher than the person: half of its smallest puff, and what it rises.
    expect(log.foot.y - log.tall - lift).toBeGreaterThan(top - 0.16);
    expect(lift).toBeGreaterThan(0.09);
  }
});

test('it falls from above, never goes through the floor, and ends still', () => {
  const log = placeLog(desk);
  expect(poseAt(log, FALL.from - 1)).toBeUndefined();
  for (let at: number = FALL.from; at <= FALL.still; at += 5) {
    expect(poseAt(log, at)?.lift).toBeGreaterThanOrEqual(0);
  }
  expect(poseAt(log, FALL.still)).toEqual(REST);
});

test('nothing of how it moves jumps', () => {
  const log = placeLog(desk);
  for (let at: number = FALL.from; at < FALL.still; at++) {
    const [before, after] = [poseAt(log, at), poseAt(log, at + 1)];
    if (!before || !after) throw new Error('It is not there');
    expect(Math.abs(after.lift - before.lift)).toBeLessThan(0.02);
    expect(Math.abs(after.angle - before.angle)).toBeLessThan(0.005);
  }
});
