import { expect, test } from 'vitest';
import { mixAt } from '../room/vanish';
import type { Body } from './body';
import {
  COMING_BACK,
  dropsAt,
  fieldFor,
  GRAVITY,
  LEAVING,
  melt,
  momentAt,
  POUR,
  RISE,
  WET,
  wetAt,
  wetOver,
} from './pour';
import program from './water.frag?raw';

const [COLUMNS, ROWS] = [94, 53];
const WIDE = COLUMNS / ROWS;

/** Where the water ends in water.frag. */
const EDGE = 0.2;

/** A head and what is under it, as large as asked and this far from the left. */
function somebody(x: number, size: number): Body {
  return Array.from({ length: COLUMNS * ROWS }, (_, i) => ({
    x: ((i % COLUMNS) + 0.5) / ROWS,
    y: (Math.floor(i / COLUMNS) + 0.5) / ROWS,
  })).filter((at) => {
    const [aside, up] = [(at.x - x) / size, (1 - at.y) / size];
    return Math.hypot(aside, up - 0.75) < 0.18 || (up < 0.52 && Math.abs(aside) < 0.42);
  });
}

const BODIES = {
  'in the middle': somebody(WIDE / 2, 1),
  'far away': somebody(1.2, 0.4),
  'cut by the edge': somebody(0.1, 1),
  'very close': somebody(0.8, 1.9),
};

function luck(seed = 7) {
  return () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
}

const pour = (body: Body, seed?: number) => melt(body, COLUMNS, ROWS, luck(seed));

/** How deep the water is there, at this moment. */
function deepAt(body: Body, at: number, leaving: boolean, seed?: number) {
  const water = pour(body, seed);
  const field = fieldFor(water);
  for (const drop of dropsAt(water, at, leaving)) field.add(drop);
  const { columns, rows, squares } = field;
  return {
    most: squares.reduce((most, one, i) => (i % 2 === 0 ? Math.max(most, one) : most), 0),
    there: (x: number, y: number) =>
      squares[(Math.floor(y * rows) * columns + Math.floor((x / WIDE) * columns)) * 2] ?? NaN,
  };
}

test('it starts from the picture as it is, and ends in it when they are back', () => {
  const nothing = { tremble: 0, made: 0, loose: 0 };
  expect(momentAt(POUR.from, true)).toEqual({ ...nothing, shut: 0 });
  expect(momentAt(RISE.still, false)).toEqual({ ...nothing, shut: 1 });
});

test('they are all water before it falls, and until it has their shape again', () => {
  const statue = { tremble: 1, made: 1, loose: 0 };
  expect(momentAt(POUR.falls, true)).toMatchObject(statue);
  expect(momentAt(RISE.stands, false)).toMatchObject(statue);
  expect(momentAt(RISE.clears, false)).toMatchObject(statue);
  expect(momentAt(POUR.lands, true).loose).toBe(1);
  expect(momentAt(RISE.rises, false).loose).toBe(1);
});

test.each(Object.entries(BODIES))('the water has all of the shape of somebody %s', (_, body) => {
  for (const [at, leaving] of [
    [POUR.falls, true],
    [RISE.stands, false],
  ] as const) {
    const { there } = deepAt(body, at, leaving);
    for (const { x, y } of body) expect(there(x, y)).toBeGreaterThan(EDGE);
  }
});

test.each(Object.entries(BODIES))('nothing is left of the water of somebody %s', (_, body) => {
  // Already some pictures before the end, or it would go away at once.
  for (const seed of [7, 11, 23, 42]) {
    expect(deepAt(body, POUR.still - 40, true, seed).most).toBeLessThan(EDGE);
  }
  expect(deepAt(body, RISE.from, false).most).toBeLessThan(EDGE);
  for (const one of pour(body).wet) expect(wetAt(one, POUR.still)[2]).toBe(0);
});

test('no drop goes away while some of it can be seen', () => {
  for (const body of Object.values(BODIES)) {
    const water = pour(body);
    let before = 0;
    for (let at: number = POUR.falls; at < POUR.still; at += 30) {
      const count = [...dropsAt(water, at, true)].length;
      expect(count).toBeGreaterThanOrEqual(before);
      before = count;
    }
  }
});

test('the water is where the person is, also when the squares have not the shape of the picture', () => {
  // A camera of 1280x800 is cut at 1216x752, and that is looked for in squares that are whole.
  const [columns, rows] = [90, 56];
  const column = 80;
  const spot = { x: (column + 0.5) / rows, y: 0.5 };
  const water = melt([spot], columns, rows, luck());
  const field = fieldFor(water);
  for (const drop of dropsAt(water, POUR.falls, true)) field.add(drop);
  let [sum, all] = [0, 0];
  for (let i = 0; i < field.squares.length; i += 2) {
    const deep = field.squares[i] ?? 0;
    sum += (((i / 2) % field.columns) + 0.5) * deep;
    all += deep;
  }
  expect(sum / all / field.columns).toBeCloseTo((column + 0.5) / columns, 3);

  // The drops on the glass are over the picture that is painted, from side to side.
  const [here = NaN] = wetOver(water, POUR.lands, 1.6);
  const [there = NaN] = wetOver(water, POUR.lands, 3.2);
  expect(there).toBeCloseTo(here * 2);
  expect(here / 1.6).toBeCloseTo((water.wet[0]?.x ?? NaN) / (columns / rows));
});

test('it falls faster and faster, as fast as things fall', () => {
  const water = { ...pour(BODIES['in the middle']), late: [], jumps: [] };
  const [head] = water.parts;
  const high = (since: number) =>
    [...dropsAt({ ...water, parts: head ? [head] : [] }, POUR.falls + since, true)][0]?.y ?? NaN;
  const [first, second, third] = [high(200), high(300), high(400)];
  expect(second - first).toBeGreaterThan(0);
  expect((third - second - (second - first)) / 0.1 ** 2).toBeCloseTo(GRAVITY);
});

test('only the water paints the person of the cut, and nobody does when they come back', () => {
  for (let at: number = POUR.from + 2; at < POUR.still; at += 10) {
    expect(mixAt(at, true, LEAVING).person).toBe(0);
  }
  for (let at = 0; at <= COMING_BACK.whole; at += 5) {
    expect(mixAt(at, false, COMING_BACK).person).toBe(0);
  }
});

test('the camera takes the place of the room while the water hides all of it', () => {
  for (let at = 0; at <= RISE.clears; at++) {
    if (mixAt(at, false, COMING_BACK).still === 1) continue;
    expect(momentAt(at, false)).toMatchObject({ shut: 1, made: 1 });
  }
  expect(mixAt(RISE.clears, false, COMING_BACK).still).toBe(0);
});

test('nothing of it jumps', () => {
  for (const leaving of [true, false]) {
    for (let at = 0; at < POUR.still; at++) {
      const [before, after] = [momentAt(at, leaving), momentAt(at + 1, leaving)];
      for (const one of ['tremble', 'made', 'loose', 'shut'] as const) {
        expect(Math.abs(after[one] - before[one])).toBeLessThan(0.02);
      }
    }
  }
});

test('no edge of the program goes backwards: what smoothstep gives then depends on the graphics', () => {
  const calls = [...program.matchAll(/smoothstep\(([^,()]+),([^,()]+),/g)];
  expect(calls.length).toBe(program.split('smoothstep(').length - 1);
  // The size of a pixel is all that is not a number, and it is never less than nothing.
  const edge = (text = '') =>
    text
      .replace(/pixel|soft/, '1')
      .split('*')
      .reduce((all, one) => all * Number(one), 1);
  for (const [, first, second] of calls) expect(edge(first)).toBeLessThan(edge(second));
});

test('what looks at the pixels next to it is worked out for all of them, and not in a branch', () => {
  const [, main = ''] = program.split('void main() {');
  const before = main.slice(0, main.indexOf('dFdx('));
  expect(main).toContain('dFdx(');
  expect(before.split('{').length).toBe(before.split('}').length);
});

test('the program has a place for each drop on the glass', () => {
  expect(program).toContain(`const int WET = ${String(WET)};`);
  expect(program).toContain(`const float EDGE = ${String(EDGE)};`);
});
