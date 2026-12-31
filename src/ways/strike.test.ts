import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import {
  COMING_BACK,
  comingBackAt,
  LANDING,
  LEAVING,
  leavingAt,
  RISE,
  SOLID,
  STRIKE,
  thunderAt,
} from './strike';

const TURNS = [
  { way: 'leaving', at: leavingAt, times: STRIKE },
  { way: 'coming back', at: comingBackAt, times: LANDING },
] as const;

test.each(TURNS)('$way starts and ends with nothing in the picture', ({ at, times }) => {
  for (const time of [0, times.still]) {
    const { dark, charge, flash, bolt, heat, trace, ember } = at(time);
    for (const one of [dark, charge, flash, bolt, heat, trace, ember]) expect(one).toBeCloseTo(0);
  }
});

test.each(TURNS)(
  '$way has one flash, which is slow to go up and slower to go down',
  ({ at, times }) => {
    const light = Array.from({ length: times.still }, (_, time) => at(time).flash);
    const most = light.indexOf(Math.max(...light));
    expect(most).toBe(times.lands + RISE);
    expect(RISE).toBeGreaterThanOrEqual(80);
    for (let time = 1; time < light.length; time++) {
      const more = (light[time] ?? 0) - (light[time - 1] ?? 0);
      if (time <= most) expect(more).toBeGreaterThanOrEqual(0);
      else expect(more).toBeLessThanOrEqual(0);
      expect(more).toBeLessThan(1 / 80);
      expect(more).toBeGreaterThan(-1 / 200);
    }
  },
);

test.each(TURNS)('$way, nothing goes away at once', ({ at, times }) => {
  for (const what of ['dark', 'charge', 'flash', 'bolt', 'heat', 'trace', 'ember'] as const) {
    const seen = Array.from({ length: times.still + 1 }, (_, time) => at(time)[what]);
    const lost = seen.map((one, time) => (seen[time - 1] ?? 0) - one);
    expect(Math.max(...lost), what).toBeLessThanOrEqual(0.025 * Math.max(...seen));
  }
});

test('they change places cleanly at impact leaving, and while lit coming back', () => {
  const isLight = ({ full, heat, thin }: ReturnType<typeof leavingAt>) =>
    full === 1 && heat >= SOLID && thin === 1;
  for (let at = LEAVING.settle; at < STRIKE.still; at++) {
    const { person } = mixAt(at, true, LEAVING);
    if (person > 0 && person < 1) {
      const m = leavingAt(at);
      expect(m.bolt).toBeGreaterThan(0.35);
      expect(m.thin).toBe(1);
    }
    if (at > STRIKE.lands + LEAVING.fade) expect(person).toBe(0);
  }
  for (let since = COMING_BACK.settle; since <= COMING_BACK.whole; since++) {
    const { still, person } = mixAt(since, false, COMING_BACK);
    if (person > 0 || still < 1) expect(isLight(comingBackAt(since))).toBe(true);
  }
});

test('the thunder moves the camera for a moment, and leaves it where it was', () => {
  expect(thunderAt(-1)).toBe(0);
  expect(thunderAt(0)).toBeCloseTo(0);
  expect(thunderAt(400)).toBeCloseTo(0, 3);
  expect(thunderAt(401)).toBe(0);
});
