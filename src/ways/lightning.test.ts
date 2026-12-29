import { expect, test } from 'vitest';
import { edgeOf, outOf } from './arcs';
import { boltAt, dice, JUMP, knotsOf, MOST, sparkLine, sparksFrom, type Line } from './bolt';
import { asideAt, bodyIn, strikeOn, valuesOf } from './lightning';
import program from './lightning.frag?raw';
import {
  clamp,
  COMING_BACK,
  comingBackAt,
  LANDING,
  LEAVING,
  leavingAt,
  smooth,
  STRIKE,
} from './strike';

/** Whether a head and shoulders are at this place. They go on under the picture, and out of its sides. */
function isThere(at: { x: number; y: number }, { x, size }: { x: number; size: number }): boolean {
  const [across, up] = [(at.x - x) / size, (1 - at.y) / size];
  return Math.hypot(across, (up - 0.72) * 0.8) < 0.17 || Math.hypot(across / 0.42, up / 0.5) < 1;
}

/** A small picture of them. */
function somebody(columns: number, rows: number, who: { x: number; size: number }) {
  const rgba = new Uint8ClampedArray(columns * rows * 4);
  for (let i = 0; i < columns * rows; i++) {
    const at = { x: ((i % columns) + 0.5) / rows, y: (Math.floor(i / columns) + 0.5) / rows };
    if (isThere(at, who)) rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

const PICTURES = [
  { name: 'in the middle', wide: 16 / 9, x: 0.89, size: 1 },
  { name: 'cut by a side', wide: 4 / 3, x: 0.2, size: 1 },
  { name: 'in an upright picture', wide: 9 / 16, x: 0.28, size: 0.6 },
  { name: 'near', wide: 16 / 9, x: 0.8, size: 1.4 },
  { name: 'very near', wide: 16 / 9, x: 1, size: 1.9 },
  { name: 'near in an upright picture', wide: 9 / 16, x: 0.3, size: 1 },
  { name: 'far away', wide: 16 / 9, x: 1.2, size: 0.4 },
] as const;

/** Many bolts on them, always the same ones. */
function strikes({ wide, x, size }: (typeof PICTURES)[number], leaving: boolean, many = 25) {
  const small = (columns: number) => somebody(columns, Math.round(columns / wide), { x, size });
  const body = bodyIn(small(48), 48, wide);
  const edge = edgeOf(small(96), 96, wide);
  return {
    body,
    edge,
    struck: Array.from({ length: many }, (_, i) => strikeOn(body, edge, leaving, dice(i * 977))),
  };
}

// The cut is a little wider or narrower than the picture where it is painted, and so are its small copies.
test.each([
  { picture: '1280x720', wide: 1280 / 720, rows: 54 },
  { picture: '1280x800, with a cut of 1216x752', wide: 1280 / 800, rows: 59 },
  { picture: '800x600, with a cut of 800x608', wide: 800 / 600, rows: 73 },
])('in $picture it knows how far somebody is, and which way is out', ({ wide, rows }) => {
  const columns = 96;
  const middle = { x: wide - 0.4, y: 0.5 };
  const rgba = new Uint8ClampedArray(columns * rows * 4);
  for (let i = 0; i < columns * rows; i++) {
    const x = (((i % columns) + 0.5) / columns) * wide;
    const y = (Math.floor(i / columns) + 0.5) / rows;
    const far = Math.hypot(x - middle.x, y - middle.y);
    rgba[i * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 + (0.3 - far) * rows));
  }
  const edge = edgeOf(rgba, columns, wide);
  for (const far of [0.15, 0.25, 0.3, 0.35, 0.45]) {
    const found = outOf(edge, { x: middle.x + far * 0.8, y: middle.y - far * 0.6 });
    expect(Math.abs(found.far - (far - 0.3))).toBeLessThan(0.008);
    expect(found.out.x).toBeCloseTo(0.8, 1);
    expect(found.out.y).toBeCloseTo(-0.6, 1);
  }
  const xs = bodyIn(rgba, columns, wide).map(({ x }) => x);
  expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(middle.x, 2);
});

test('each smoothstep of the program goes from less to more, or it could be anything', () => {
  const swells = [leavingAt, comingBackAt].flatMap((at) =>
    Array.from({ length: 220 }, (_, i) => at(i * 10).swell),
  );
  const pairs = [
    ...program.matchAll(/smoothstep\(((?:[^,()]|\([^()]*\))+), ((?:[^,()]|\([^()]*\))+),/g),
  ];
  expect(pairs.length).toBe(program.split('smoothstep(').length - 1);
  for (const [, less = '', more = ''] of pairs) {
    // More than something, whatever it is.
    if (more === `${less} + 1.6 * pixel`) continue;
    for (const swell of [Math.min(...swells), Math.max(...swells)]) {
      const [low, high] = [less, more].map((edge) =>
        edge
          .split('*')
          .reduce((all, one) => all * (one.trim() === 'swell' ? swell : Number(one)), 1),
      );
      expect(low, `${less} and ${more}`).toBeLessThan(high ?? NaN);
    }
  }
});

test.each(PICTURES)('$name, light covers all of them when they change places', (picture) => {
  // How much further than somebody the light has to be in lightning.frag to hide them.
  const MARGIN = 0.13;
  for (const [leaving, from, until] of [
    [true, LEAVING.hide, LEAVING.hide + LEAVING.fade],
    [false, COMING_BACK.whole - COMING_BACK.settle, COMING_BACK.whole],
  ] as const) {
    const { body, struck } = strikes(picture, leaving);
    for (const one of struck) {
      for (let at = from; at <= until; at += 10) {
        const { few = {}, ones = {} } = valuesOf(one, at, leaving);
        expect(few['drawn']).toEqual(few['body']);
        const trail = ones['trail'] ?? [];
        const furthest = Math.max(...body.map(({ x, y }) => Math.abs(x - asideAt(trail, y))));
        expect(few['filled']).toBeGreaterThan(furthest + MARGIN);
      }
    }
  }
});

test.each(PICTURES)('$name, all the lines fit in the program', (picture) => {
  for (const leaving of [true, false]) {
    const { still } = leaving ? STRIKE : LANDING;
    const times = Array.from({ length: Math.floor(still / 30) }, (_, i) => i * 30 + 10);
    const counts = strikes(picture, leaving, 8).struck.flatMap((one) =>
      times.map((at) => valuesOf(one, at, leaving).whole?.['count'] ?? Infinity),
    );
    // A line that does not fit is not painted, and none is as long as this.
    expect(Math.max(...counts)).toBeLessThan(MOST - 25);
  }
});

test('a piece of somebody, as small as they can be found, is painted too', () => {
  for (const [place, wide] of [
    [0, 16 / 9],
    [48 * 20 + 47, 16 / 9],
    [48 * 84 + 10, 9 / 16],
  ] as const) {
    const one = (columns: number) =>
      new Uint8ClampedArray(columns * Math.round(columns / wide) * 4);
    const small = one(48);
    small[place * 4 + 3] = 255;
    const body = bodyIn(small, 48, wide);
    expect(body).toHaveLength(1);
    for (const leaving of [true, false]) {
      const struck = strikeOn(body, edgeOf(one(96), 96, wide), leaving, dice(place));
      for (let at = 10; at < (leaving ? STRIKE.still : LANDING.still); at += 10) {
        const { few = {}, ones = {}, knots } = valuesOf(struck, at, leaving);
        const numbers = [...Object.values(few).flat(), ...Object.values(ones).flat(), ...knots];
        expect(numbers.every(Number.isFinite)).toBe(true);
        // The program divides by all of these.
        const [top = NaN, bottom = NaN] = few['drawn'] as readonly number[];
        expect(bottom - top).toBeGreaterThan(0);
        expect(few['large']).toBeGreaterThan(0);
        expect(few['thin']).toBeGreaterThan(0);
      }
    }
  }
});

test('the program fits in any computer with WebGL2', () => {
  const MOST_OUTSIDE = 224;
  const sizes = new Map(
    [...program.matchAll(/const int (\w+) = (\d+);/g)].map(([, name, size]) => [
      name,
      Number(size),
    ]),
  );
  // As if each one took a whole place, which is the worst that can happen.
  const outside = [...program.matchAll(/^uniform \w+ \w+(?:\[(\w+)\])?;$/gm)].reduce(
    (sum, [, many]) => sum + (many ? (sizes.get(many) ?? NaN) : 1),
    0,
  );
  expect(outside).toBeGreaterThan(20);
  expect(outside).toBeLessThanOrEqual(MOST_OUTSIDE);
  // And in a block, 16 KB of them.
  expect(MOST * 16).toBeLessThanOrEqual(16_384);
  expect(sizes.get('MOST')).toBe(MOST);
  // The other list is as long there as here.
  const [struck] = strikes(PICTURES[0], true, 1).struck;
  if (!struck) throw new Error('No bolt');
  expect(valuesOf(struck, 10, true).ones?.['trail']).toHaveLength(sizes.get('TRAIL') ?? 0);
});

test('a bolt keeps its shape for a moment, and then it jumps to another one', () => {
  const bolt = {
    way: [
      { x: 0.8, y: -0.1 },
      { x: 0.9, y: 0.2 },
      { x: 0.9, y: 1 },
    ],
    size: 1,
    seed: 5,
  };
  const shape = (at: number) => boltAt(bolt, { reach: 1, bright: 1, at }).main;
  expect(shape(JUMP * 3 + 1)).toEqual(shape(JUMP * 4 - 1));
  expect(shape(JUMP * 4 + 1)).not.toEqual(shape(JUMP * 4 - 1));
  // Both ends stay where they are.
  expect(shape(0).at(0)).toMatchObject({ x: 0.8, y: -0.1 });
  expect(shape(0).at(-1)).toMatchObject({ x: 0.9, y: 1 });
});

test('sparks fall, bounce and never go through the floor', () => {
  const burst = { count: 60, born: 0, until: 900, floor: 0.95, push: 1.5 };
  for (const spark of sparksFrom({ x: 0.9, y: 0.3 }, burst, dice(3))) {
    const seen = Array.from({ length: 90 }, (_, i) => sparkLine(spark, i * 10)).flat();
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen.map(({ y }) => y))).toBeLessThanOrEqual(spark.floor + 1e-9);
    expect(sparkLine(spark, 900)).toEqual([]);
  }
});

/** The most that something loses from one moment to the next. */
const mostLost = (seen: readonly number[]) =>
  Math.max(...seen.map((one, i) => (seen[i - 1] ?? 0) - one));

/** The brightest place of a spark, worked out as lightning.frag does. */
function paintedLight(spark: Line): number {
  const [x0 = 0, y0 = 0, from = 0, , x1 = 0, y1 = 0, to = 0] = knotsOf([], [spark]);
  const along = { x: x1 - x0, y: y1 - y0 };
  const long2 = along.x ** 2 + along.y ** 2 + 1e-10;
  const lights = [
    [x0, y0],
    [x1, y1],
  ].map(([x = 0, y = 0]) => {
    const part = ((x - x0) * along.x + (y - y0) * along.y) / long2;
    return from + (to - from) * Math.min(1, Math.max(0, part));
  });
  return Math.max(...lights);
}

test('a spark is never there at one moment and gone at the next', () => {
  // The slow ones stop on the floor long before they go out.
  const burst = { count: 60, born: 0, until: 900, floor: 0.95, push: 0.8 };
  for (const spark of sparksFrom({ x: 0.9, y: 0.95 }, burst, dice(3))) {
    const bright = Array.from({ length: 1000 }, (_, i) => {
      const at = spark.born + 1 + i;
      return paintedLight(sparkLine(spark, at));
    });
    expect(mostLost(bright)).toBeLessThan(0.05);
  }
});

test.each(PICTURES)('$name, the bolt goes away piece by piece', (picture) => {
  for (const one of strikes(picture, true, 3).struck) {
    const bright = Array.from({ length: (STRIKE.still - STRIKE.lands) / 2 }, (_, i) => {
      const { knots } = valuesOf({ ...one, arcs: [], sparks: [] }, STRIKE.lands + i * 2, true);
      return knots.reduce((sum, one, j) => (j % 4 === 2 ? sum + one : sum), 0);
    });
    // All of its branches are more than this.
    expect(mostLost(bright)).toBeLessThan(5);
  }
});

/** How bright the walls are, from 0 to 1 as in a picture, and somebody in front of them. */
const WALLS = { dark: 0.2, grey: 0.62, white: 0.92 };
const SKIN = 0.45;

/** In milliseconds. */
const STEP = 5;

/**
 * The mean relative luminance of a whole turn with each of the walls, worked out in some squares as lightning.frag does with
 * the values that it gets. Only what is large is here: the thin lines and what shines close to them are not.
 */
function meanLights(picture: (typeof PICTURES)[number], leaving: boolean): number[][] {
  const { wide } = picture;
  const { edge, struck } = strikes(picture, leaving, 1);
  const [one] = struck;
  if (!one) throw new Error('No bolt');
  const [columns, rows] = [Math.round(24 * wide), 12];
  const squares = Array.from({ length: columns * rows }, (_, i) => {
    const x = (((i % columns) + 0.5) / columns) * wide;
    const y = (Math.floor(i / columns) + 0.5) / rows;
    return {
      x,
      y,
      isBody: isThere({ x, y }, picture),
      far: Math.max(0, outOf(edge, { x, y }).far),
    };
  });
  const walls = Object.values(WALLS);
  const dims = Number(/const float DIMS = ([\d.]+);/.exec(program)?.[1]);
  const reach = 0.28 * Math.min(1, wide / 1.4);
  const { still } = leaving ? STRIKE : LANDING;
  const lights: number[][] = walls.map(() => []);
  for (let at = 0; at < still; at += STEP) {
    const { few = {}, ones = {} } = valuesOf(one, at, leaving);
    const number = (name: string) => Number(few[name]);
    const pair = (name: string) => few[name] as readonly [number, number];
    const trail = ones['trail'] ?? [];
    const [[top, bottom], [head, foot]] = [pair('drawn'), pair('body')];
    const [thin, bend, heat, filled] = [
      number('thin'),
      number('bend'),
      number('heat'),
      number('filled'),
    ];
    const [there, flash, dark] = [number('there'), number('flash'), number('dark')];
    const hot = smooth((heat - 2) / 4.5);
    const isWhole = thin > 1 - 1e-4;
    const sums = walls.map(() => 0);
    for (const { x, y, isBody, far } of squares) {
      const aside = x - asideAt(trail, y);
      const beam = Math.hypot(aside, 0.07) - 0.07;
      const [body, bolt] = [0.8 * Math.exp(-far / reach), 0.8 * Math.exp(-beam / reach)];
      const strong = flash * (0.12 + 0.88 * (1 - (1 - body) * (1 - bolt)));
      const cold = isBody && there < 0 ? 0.42 * heat * (1 - hot) * 0.7 : 0;
      // The same way back from where the shape of light is now to where it was in them.
      const v = (y - top) / (bottom - top);
      const tail = Math.max(0.02, clamp((1 - v) / 0.75) ** 0.8);
      const going = bend < 1 ? 0 : smooth((1 - thin) / 0.5);
      const narrow = thin ** (1 + bend * (1 - clamp(v))) * (1 + (tail - 1) * going);
      const fromY = head + (foot - head) * v;
      const from = { x: asideAt(trail, fromY) + aside / narrow, y: fromY };
      const isInside = (isWhole || (v >= 0 && v <= 1)) && isThere(from, picture);
      const solid = isInside ? hot * smooth((filled - Math.abs(aside / narrow)) / 0.05) : 0;
      walls.forEach((wall, i) => {
        const under = isBody && there !== 0 ? SKIN : wall;
        const lost = (dark * dims) / Math.max(dims, under ** 2);
        const light = strong * (under * (0.12 + 0.88 * under) * 2.4 + 0.03) + cold;
        const room = 1 - (1 - under * (1 - lost)) * Math.exp(-light);
        sums[i] = (sums[i] ?? 0) + (room + (0.97 - room) * solid) ** 2.2;
      });
    }
    lights.forEach((light, i) => light.push((sums[i] ?? 0) / squares.length));
  }
  return lights;
}

/** How many times it goes up or down by this much, one after the other. */
function turnsOf(light: readonly number[], much: number): number {
  let [turns, way, low, high] = [0, 0, Infinity, -Infinity];
  for (const one of light) {
    [low, high] = [Math.min(low, one), Math.max(high, one)];
    const now = way <= 0 && one - low >= much ? 1 : way >= 0 && high - one >= much ? -1 : 0;
    if (now === 0) continue;
    turns++;
    [way, low, high] = [now, one, one];
  }
  return turns;
}

/** From a tenth to nine tenths of the way up, in milliseconds. */
function riseOf(light: readonly number[]): number {
  const most = Math.max(...light);
  const top = light.indexOf(most);
  const least = Math.min(...light.slice(0, top));
  const last = (part: number) =>
    light.slice(0, top).findLastIndex((one) => one <= least + part * (most - least));
  return (last(0.9) - last(0.1)) * STEP;
}

test.each(PICTURES)('$name, one flash, and all that gives light goes up slowly', (picture) => {
  for (const leaving of [true, false]) {
    meanLights(picture, leaving).forEach((light, i) => {
      const what = `${Object.keys(WALLS)[i] ?? ''} walls, ${leaving ? 'leaving' : 'coming back'}`;
      // Up and down. Getting dark before it is not a change of a tenth.
      expect(turnsOf(light, 0.1), what).toBeLessThanOrEqual(2);
      // Getting dark, the bolt, and getting light: nothing that blinks, also when it is not so much.
      expect(turnsOf(light, 0.02), what).toBeLessThanOrEqual(4);
      expect(riseOf(light), what).toBeGreaterThanOrEqual(100);
    });
  }
});

test('in the program, the bolt jumps and what is large does not', () => {
  const functions = program.split(/^(?=\w+ \w+\([^)]*\) \{)/m);
  const shape = functions.find((one) => one.startsWith('vec4 shape('));
  expect(shape).toContain('seconds');
  expect(shape).not.toMatch(/\bjump\b/);
  // Only the edge of the person has it, which is thin.
  expect(functions.find((one) => one.startsWith('void main('))?.match(/\bjump\b/g)).toHaveLength(2);
});
